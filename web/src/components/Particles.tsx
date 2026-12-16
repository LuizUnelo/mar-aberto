'use client';

import { useEffect, useMemo, useRef } from 'react';
import { sample, type Grid } from '@/lib/grid';
import type { Loaded } from './useData';
import type { AnimKind, Viewport } from './mapLayers';

/**
 * Partículas que correm pelo campo de vento, ondas ou correntes, com rastro (estilo Windy).
 * Trabalham em pixels da tela: a cada quadro cada partícula vê onde está (lon/lat),
 * lê o vetor ali e anda. O mapa é sempre "norte para cima", então a conversão é barata.
 */
type Field = { u: Grid; v: Grid; px: number }; // px: pixels por quadro para cada unidade do vetor

function wavesUV(dir: Grid, hs: Grid): { u: Grid; v: Grid } {
  const u = new Float32Array(dir.data.length);
  const v = new Float32Array(dir.data.length);
  for (let i = 0; i < u.length; i++) {
    const to = ((dir.data[i] + 180) * Math.PI) / 180; // direção vem "de onde"; a onda anda para o lado oposto
    const h = hs.data[i];
    const s = Number.isNaN(h) || Number.isNaN(dir.data[i]) ? NaN : 0.6 + h; // anda mais rápido quanto maior
    u[i] = Math.sin(to) * s;
    v[i] = Math.cos(to) * s;
  }
  return { u: { ...dir, data: u }, v: { ...dir, data: v } };
}

const STYLE: Record<AnimKind, { count: number; life: number; width: number; color: string; fade: number }> = {
  wind: { count: 2600, life: 90, width: 1.1, color: 'rgba(255,255,255,0.85)', fade: 0.93 },
  waves: { count: 1300, life: 70, width: 2, color: 'rgba(255,255,255,0.7)', fade: 0.9 },
  cur: { count: 1800, life: 140, width: 1.5, color: 'rgba(255,255,255,0.9)', fade: 0.96 },
};

export default function Particles({ data, kind, hour, viewport, dark = false }: { data: Loaded; kind: AnimKind | null; hour: number; viewport: Viewport | null; dark?: boolean }) {
  const darkRef = useRef(dark);
  darkRef.current = dark;
  const cv = useRef<HTMLCanvasElement>(null);

  const field: Field | null = useMemo(() => {
    if (!kind) return null;
    const h = Math.min(hour, data.forecast.times.length - 1);
    if (kind === 'wind') return { u: data.forecast.u[h], v: data.forecast.v[h], px: 0.16 };
    if (kind === 'cur') return { ...data.currents, px: 5 };
    return { ...wavesUV(data.forecast.waveDir[h], data.forecast.waveHeight[h]), px: 0.55 };
  }, [data, kind, hour]);

  const fieldRef = useRef(field);
  fieldRef.current = field;
  const vpRef = useRef(viewport);
  vpRef.current = viewport;

  useEffect(() => {
    const canvas = cv.current;
    if (!canvas || !kind) return;
    const ctx = canvas.getContext('2d')!;
    const st = STYLE[kind];
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let version = -1;
    let lonAt: (x: number) => number = () => NaN;
    let latRow: Float64Array = new Float64Array(0);
    let px: Float32Array, py: Float32Array, age: Uint16Array;
    let raf = 0;
    let frame = 0;

    const spawn = (i: number) => {
      px[i] = Math.random() * w;
      py[i] = Math.random() * h;
      age[i] = Math.floor(Math.random() * st.life);
    };

    const setup = (vp: Viewport) => {
      w = vp.width;
      h = vp.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const [lonL] = vp.unproject(0, h / 2);
      const [lonR] = vp.unproject(w, h / 2);
      lonAt = (x) => lonL + ((lonR - lonL) * x) / w;
      latRow = new Float64Array(Math.ceil(h) + 1);
      for (let y = 0; y <= h; y++) latRow[y] = vp.unproject(w / 2, y)[1];
      const n = Math.round((st.count * w * h) / (1280 * 800));
      px = new Float32Array(n);
      py = new Float32Array(n);
      age = new Uint16Array(n);
      for (let i = 0; i < n; i++) spawn(i);
      ctx.clearRect(0, 0, w, h);
      version = vp.version;
    };

    const step = () => {
      raf = requestAnimationFrame(step);
      const vp = vpRef.current;
      const f = fieldRef.current;
      if (!vp || !f || document.visibilityState !== 'visible') return;
      if (vp.version !== version || vp.width !== w || vp.height !== h) setup(vp);
      if (reduce && frame++ % 3) return; // menos movimento para quem pediu
      // apaga um pouco do quadro anterior: vira o rastro
      ctx.globalCompositeOperation = 'destination-in';
      ctx.fillStyle = `rgba(0,0,0,${st.fade})`;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = darkRef.current ? st.color.replace('255,255,255', '15,30,45') : st.color;
      ctx.lineWidth = st.width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < px.length; i++) {
        const x = px[i];
        const y = py[i];
        const yi = y | 0;
        const lat = latRow[yi];
        const lon = lonAt(x);
        const u = sample(f.u, lat, lon);
        const v = sample(f.v, lat, lon);
        if (Number.isNaN(u) || Number.isNaN(v) || ++age[i] > st.life) {
          spawn(i);
          age[i] = 0;
          continue;
        }
        const nx = x + u * f.px;
        const ny = y - v * f.px;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) {
          spawn(i);
          age[i] = 0;
          continue;
        }
        ctx.moveTo(x, y);
        ctx.lineTo(nx, ny);
        px[i] = nx;
        py[i] = ny;
      }
      ctx.stroke();
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [kind]);

  if (!kind) return null;
  return <canvas ref={cv} aria-hidden className="pointer-events-none absolute inset-0 z-[1]" />;
}
