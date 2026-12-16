'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { contours, upsample } from '@/lib/grid';
import { fieldCanvas, type FieldCanvas } from '@/lib/render';
import { layer } from '@/lib/layers';
import { staticArrowLayer, arrowsFor, depthLabels, scalarField, showIsobars, spotLabel, type MapProps } from './mapLayers';

/**
 * Mapa desenhado em canvas 2D, para navegadores sem WebGL.
 * Projeção equiretangular com correção do cosseno da latitude: boa para uma área de poucos graus.
 */
type View = { lon: number; lat: number; ppd: number }; // centro e pixels por grau de longitude

const K = Math.cos((20 * Math.PI) / 180); // encurtamento da longitude perto de 20° S
const cssVar = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

export default function MapView2D({ data, state, waypoints, picked, gps, flyTo, onPick, onView, spots = [] }: MapProps) {
  const [[lw, ls], [le, ln]] = data.region.maxBounds;
  const LIMITS = { west: lw, east: le, south: ls, north: ln };
  const onViewRef = useRef(onView);
  onViewRef.current = onView;
  const vCount = useRef(0);
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View | null>(null);
  const viewRef = useRef<View | null>(null);
  viewRef.current = view;

  // tamanho do quadro e enquadramento inicial na área com dados
  useEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setSize({ w, h });
      setView((v) => {
        if (v) return v;
        const pad = 16;
        const DATA_BOX = data.region.box;
        const ppdX = (w - 2 * pad) / ((DATA_BOX.east - DATA_BOX.west) * K);
        const ppdY = (h - 2 * pad) / (DATA_BOX.north - DATA_BOX.south);
        return { lon: (DATA_BOX.west + DATA_BOX.east) / 2, lat: (DATA_BOX.north + DATA_BOX.south) / 2, ppd: Math.min(ppdX, ppdY) };
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!flyTo) return;
    const t = setTimeout(() => {
      const panelW = window.innerWidth >= 768 ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--panel-w')) || 0 : 0;
      const sheetH = window.innerWidth < 768 ? window.innerHeight * 0.45 : 0;
      setView((v) => {
        if (!v) return v;
        const ppd = Math.max(v.ppd, 380);
        // desloca o centro para o ponto cair no meio da parte visível do mapa
        return { ppd, lon: flyTo.center[0] + panelW / 2 / (ppd * K), lat: flyTo.center[1] - sheetH / 2 / ppd };
      });
    }, 60);
    return () => clearTimeout(t);
  }, [flyTo]);

  // camadas que só mudam com dados, camada ou hora
  const fieldA = useMemo<FieldCanvas>(() => {
    const def = layer(state.a);
    const { grid, smooth } = scalarField(data, state.a, state.hour);
    const [min, max] = state.ranges[state.a];
    return fieldCanvas(grid, { palette: def.palette, min, max, log: def.log }, smooth);
  }, [data, state.a, state.hour, state.ranges]);

  const fieldB = useMemo<FieldCanvas | null>(() => {
    if (!state.b || state.b === state.a) return null;
    const def = layer(state.b);
    const { grid, smooth } = scalarField(data, state.b, state.hour);
    const [min, max] = state.ranges[state.b];
    return fieldCanvas(grid, { palette: def.palette, min, max, log: def.log }, smooth);
  }, [data, state.a, state.b, state.hour, state.ranges]);

  const depthLines = useMemo(() => contours((data.depth.nlat > 200 ? data.depth : upsample(data.depth, 2)), [50, 100, 200, 500, 1000, 2000, 3000]), [data]);
  const depthTags = useMemo(() => depthLabels(depthLines, data.region.box), [depthLines]);
  const isotherms = useMemo(() => (state.isotherms ? contours(data.sst, Array.from({ length: 40 }, (_, i) => 22 + i * 0.5)) : []), [data, state.isotherms]);
  const isobars = useMemo(
    () => (showIsobars(state) ? contours(upsample(data.forecast.pressure[state.hour], 6), Array.from({ length: 40 }, (_, i) => 1000 + i)) : []),
    [data, state.isobars, state.a, state.b, state.hour],
  );
  const arrows = useMemo(() => {
    const id = staticArrowLayer(state);
    return id ? arrowsFor(data, id, state.hour).features : [];
  }, [data, state]);

  // desenho
  useEffect(() => {
    const canvas = cv.current;
    if (!canvas || !view || !size.w) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const X = (lon: number) => size.w / 2 + (lon - view.lon) * view.ppd * K;
    const Y = (lat: number) => size.h / 2 - (lat - view.lat) * view.ppd;

    ctx.fillStyle = cssVar('--color-map-base');
    ctx.fillRect(0, 0, size.w, size.h);

    const drawField = (f: FieldCanvas, alpha: number) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(f.canvas, X(f.west), Y(f.north), X(f.east) - X(f.west), Y(f.south) - Y(f.north));
      ctx.restore();
    };
    drawField(fieldA, 1);
    if (fieldB) drawField(fieldB, state.opacityB);

    const lines = (sets: { level: number; lines: [number, number][][] }[], style: (level: number) => [string, number, number[]]) => {
      for (const { level, lines: ls } of sets) {
        const [color, width, dash] = style(level);
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.setLineDash(dash);
        ctx.beginPath();
        for (const [a, b] of ls) {
          ctx.moveTo(X(a[0]), Y(a[1]));
          ctx.lineTo(X(b[0]), Y(b[1]));
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
    };
    if (state.isotherms) lines(isotherms, () => ['rgba(0,0,0,.45)', 0.8, []]);
    if (state.depthLines)
      lines(depthLines, (lv) => [`rgba(255,255,255,${lv === 200 ? 0.6 : lv === 1000 ? 0.4 : 0.22})`, lv === 200 ? 1.3 : lv === 1000 ? 1 : 0.6, [4, 3]]);

    // terra
    ctx.fillStyle = cssVar('--color-land');
    for (const f of data.land.features) {
      const g = f.geometry;
      const polys = g.type === 'MultiPolygon' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates] : [];
      ctx.beginPath();
      for (const poly of polys)
        for (const ring of poly) {
          ring.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))));
          ctx.closePath();
        }
      ctx.fill('evenodd');
    }

    if (showIsobars(state)) lines(isobars, (lv) => [state.a === 'pres' ? '#14202b' : cssVar('--color-text'), lv % 4 === 0 ? 1.8 : 0.9, []]);

    if (state.depthLines) {
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const t of depthTags) {
        const x = X(t.lon);
        const y = Y(t.lat);
        const w = ctx.measureText(t.text).width + 10;
        ctx.fillStyle = 'rgba(11,18,24,.55)';
        ctx.fillRect(x - w / 2, y - 8, w, 16);
        ctx.fillStyle = '#fff';
        ctx.fillText(t.text, x, y);
      }
    }

    // setas
    for (const f of arrows) {
      const [lon, lat] = (f.geometry as GeoJSON.Point).coordinates as unknown as [number, number];
      const { dir, speed } = f.properties as { dir: number; speed: number };
      const s = Math.min(1, 0.45 + speed * 0.25) * 22;
      ctx.save();
      ctx.translate(X(lon), Y(lat));
      ctx.rotate((dir * Math.PI) / 180);
      ctx.beginPath();
      ctx.moveTo(0, -s / 2);
      ctx.lineTo(s * 0.22, -s * 0.1);
      ctx.lineTo(s * 0.07, -s * 0.1);
      ctx.lineTo(s * 0.07, s / 2);
      ctx.lineTo(-s * 0.07, s / 2);
      ctx.lineTo(-s * 0.07, -s * 0.1);
      ctx.lineTo(-s * 0.22, -s * 0.1);
      ctx.closePath();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#0b1218';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
    }

    // posição GPS
    if (gps) {
      ctx.fillStyle = cssVar('--color-gps');
      ctx.globalAlpha = 0.15;
      ctx.beginPath();
      ctx.arc(X(gps[1]), Y(gps[0]), 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(X(gps[1]), Y(gps[0]), 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // ponto tocado
    if (picked) {
      ctx.beginPath();
      ctx.arc(X(picked[1]), Y(picked[0]), 7, 0, Math.PI * 2);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    // pontos para marlim
    for (const sp of spots) {
      const x = X(sp.lon);
      const y = Y(sp.lat);
      const label = spotLabel(sp);
      ctx.font = '800 12px system-ui, sans-serif';
      const w = ctx.measureText(label).width + 18;
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y - 14, w, 28, 14);
      ctx.fillStyle = sp.species === 'azul' ? '#1f6fe5' : '#e07a12';
      ctx.shadowColor = 'rgba(0,0,0,.5)';
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x, y + 1);
    }

    // waypoints: gota com número
    waypoints.forEach((w, i) => {
      const x = X(w.lon);
      const y = Y(w.lat);
      ctx.save();
      ctx.translate(x, y - 20);
      ctx.beginPath();
      ctx.arc(0, 0, 13, Math.PI * 0.75, Math.PI * 2.25);
      ctx.lineTo(0, 20);
      ctx.closePath();
      ctx.fillStyle = cssVar('--color-waypoint');
      ctx.shadowColor = 'rgba(0,0,0,.5)';
      ctx.shadowBlur = 6;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = cssVar('--color-on-waypoint');
      ctx.font = '800 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), 0, 0);
      ctx.restore();
    });
  }, [view, size, fieldA, fieldB, state, depthLines, depthTags, isotherms, isobars, arrows, data, waypoints, picked, gps, spots]);

  // conta para as partículas onde está cada pixel
  useEffect(() => {
    if (!view || !size.w) return;
    onViewRef.current?.({
      width: size.w,
      height: size.h,
      version: ++vCount.current,
      unproject: (x, y) => [view.lon + (x - size.w / 2) / (view.ppd * K), view.lat - (y - size.h / 2) / view.ppd],
    });
  }, [view, size]);

  // arrastar, pinça, roda do mouse e toque
  useEffect(() => {
    const canvas = cv.current!;
    const pts = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let pinch: { d: number; ppd: number } | null = null;

    const clamp = (v: View): View => {
      const ppd = Math.min(4000, Math.max(60, v.ppd));
      return { ppd, lon: Math.min(LIMITS.east, Math.max(LIMITS.west, v.lon)), lat: Math.min(LIMITS.north, Math.max(LIMITS.south, v.lat)) };
    };
    const toLonLat = (x: number, y: number, v: View) => {
      const r = canvas.getBoundingClientRect();
      return { lon: v.lon + (x - r.left - r.width / 2) / (v.ppd * K), lat: v.lat - (y - r.top - r.height / 2) / v.ppd };
    };
    const zoomAt = (x: number, y: number, factor: number) =>
      setView((v) => {
        if (!v) return v;
        const p = toLonLat(x, y, v);
        const ppd = Math.min(4000, Math.max(60, v.ppd * factor));
        const r = canvas.getBoundingClientRect();
        return clamp({ ppd, lon: p.lon - (x - r.left - r.width / 2) / (ppd * K), lat: p.lat + (y - r.top - r.height / 2) / ppd });
      });

    const down = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = 0;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), ppd: viewRef.current!.ppd };
      }
    };
    const move = (e: PointerEvent) => {
      const prev = pts.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const target = (pinch.ppd * d) / pinch.d;
        const cur = viewRef.current!.ppd;
        zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, target / cur);
      } else if (pts.size === 1) {
        setView((v) => (v ? clamp({ ...v, lon: v.lon - dx / (v.ppd * K), lat: v.lat + dy / v.ppd }) : v));
      }
    };
    const up = (e: PointerEvent) => {
      const wasSingle = pts.size === 1;
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (wasSingle && moved < 6 && viewRef.current) {
        const v = viewRef.current;
        const r = canvas.getBoundingClientRect();
        // toque num waypoint abre o próprio waypoint
        const X = (lon: number) => r.width / 2 + (lon - v.lon) * v.ppd * K;
        const Y = (lat: number) => r.height / 2 - (lat - v.lat) * v.ppd;
        const hit =
          spots.find((sp) => Math.hypot(X(sp.lon) - (e.clientX - r.left), Y(sp.lat) - (e.clientY - r.top)) < 18) ??
          waypoints.find((w) => Math.hypot(X(w.lon) - (e.clientX - r.left), Y(w.lat) - 20 - (e.clientY - r.top)) < 18);
        if (hit) onPick(hit.lat, hit.lon);
        else {
          const p = toLonLat(e.clientX, e.clientY, v);
          onPick(p.lat, p.lon);
        }
      }
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015));
    };
    const key = (e: KeyboardEvent) => {
      const step = 60;
      const r = canvas.getBoundingClientRect();
      if (e.key === '+' || e.key === '=') zoomAt(r.left + r.width / 2, r.top + r.height / 2, 1.4);
      else if (e.key === '-') zoomAt(r.left + r.width / 2, r.top + r.height / 2, 1 / 1.4);
      else if (e.key.startsWith('Arrow')) {
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        setView((v) => (v ? clamp({ ...v, lon: v.lon + dx / (v.ppd * K), lat: v.lat - dy / v.ppd }) : v));
      } else return;
      e.preventDefault();
    };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', wheel, { passive: false });
    canvas.addEventListener('keydown', key);
    return () => {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('wheel', wheel);
      canvas.removeEventListener('keydown', key);
    };
  }, [waypoints, spots, onPick]);

  return (
    <div ref={wrap} className="absolute inset-0">
      <canvas
        ref={cv}
        tabIndex={0}
        role="application"
        aria-label="Mapa do mar com camadas de dados. Arraste para mover, use a roda ou as teclas + e − para aproximar."
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', touchAction: 'none', cursor: 'grab' }}
      />
    </div>
  );
}
