import type { Grid } from '@/lib/grid';
import { arrowFeatures, waveArrowFeatures } from '@/lib/render';
import type { LayerId } from '@/lib/layers';
import { MS_TO_KN } from '@/lib/format';
import type { Loaded } from './useData';
import type { Waypoint } from '@/lib/waypoints';
import type { Spot } from '@/lib/marlin';

export type AnimKind = 'wind' | 'waves' | 'cur';

/** Como converter um ponto da tela em lon/lat; version muda a cada movimento do mapa. */
export type Viewport = { width: number; height: number; version: number; unproject: (x: number, y: number) => [number, number] };

export type MapState = {
  a: LayerId;
  anim: 'auto' | 'off' | AnimKind; // partículas animadas por cima da cor
  b: LayerId | null;
  opacityB: number;
  ranges: Record<LayerId, [number, number]>;
  hour: number;
  isobars: boolean;
  depthLines: boolean;
  isotherms: boolean;
  theme: 'noite' | 'sol';
};

export type MapProps = {
  data: Loaded;
  state: MapState;
  waypoints: Waypoint[];
  picked: [number, number] | null;
  gps: [number, number] | null;
  flyTo: { center: [number, number]; key: number } | null;
  onPick: (lat: number, lon: number) => void;
  onFail?: () => void;
  spots?: Spot[];
  onView?: (v: Viewport) => void;
};

export const spotLabel = (s: Spot) => `${s.species === 'azul' ? 'A' : 'B'}${s.rank}`;

export const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** Campo escalar de uma camada na hora escolhida. */
export function scalarField(d: Loaded, id: LayerId, hour: number): { grid: Grid; smooth: number } {
  switch (id) {
    case 'sst':
      return { grid: d.sst, smooth: 1 };
    case 'chl':
      return { grid: d.chl, smooth: 1 };
    case 'cur':
      return { grid: d.curSpeed, smooth: 2 };
    case 'wind':
      return { grid: d.windSpeed[hour], smooth: 8 };
    case 'waves':
      return { grid: d.forecast.waveHeight[hour], smooth: 8 };
    case 'pres':
      return { grid: d.forecast.pressure[hour], smooth: 8 };
  }
}

export function arrowsFor(d: Loaded, id: LayerId, hour: number): GeoJSON.FeatureCollection {
  if (id === 'cur') return arrowFeatures(d.currents.u, d.currents.v, 0.3, MS_TO_KN, d.sst);
  if (id === 'wind') return arrowFeatures(d.forecast.u[hour], d.forecast.v[hour], 0.5, MS_TO_KN);
  if (id === 'waves') return waveArrowFeatures(d.forecast.waveDir[hour], d.forecast.waveHeight[hour], 0.5);
  return EMPTY;
}

export function arrowLayerOf(state: MapState): AnimKind | null {
  return ([state.a, state.b].find((id) => id === 'cur' || id === 'wind' || id === 'waves') as AnimKind | undefined) ?? null;
}

/** Qual campo está animado: o escolhido, ou no automático o da camada de vento/ondas/correntes. */
export const animOf = (s: MapState): AnimKind | null => (s.anim === 'off' ? null : s.anim === 'auto' ? arrowLayerOf(s) : s.anim);

/** Setas fixas só quando aquele campo não está animado. */
export const staticArrowLayer = (s: MapState): AnimKind | null => {
  const a = arrowLayerOf(s);
  return a && a !== animOf(s) ? a : null;
};

/** O navegador consegue desenhar com WebGL? */
export function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/**
 * Onde escrever "200 m", "1.000 m"... : um rótulo por nível em cada faixa de latitude,
 * no trecho mais perto da costa (a quebra da plataforma), sem encostar em outro rótulo.
 */
export function depthLabels(
  sets: { level: number; lines: [number, number][][] }[],
  box: { west: number; east: number; south: number; north: number },
): { lon: number; lat: number; text: string }[] {
  const out: { lon: number; lat: number; text: string }[] = [];
  const bands: number[] = [];
  for (let b = box.north - 0.4; b > box.south + 0.25; b -= 0.7) bands.push(b);
  for (const { level, lines } of sets) {
    if (![200, 1000, 2000].includes(level)) continue;
    for (const target of bands) {
      let best: { lon: number; lat: number } | null = null;
      for (const seg of lines) {
        const lat = (seg[0][1] + seg[1][1]) / 2;
        if (Math.abs(lat - target) > 0.12) continue;
        const lon = (seg[0][0] + seg[1][0]) / 2;
        if (lon < box.west + 0.15 || lon > box.east - 0.15) continue;
        if (!best || lon < best.lon) best = { lon, lat };
      }
      if (!best) continue;
      const { lon, lat } = best;
      if (out.some((o) => Math.hypot((o.lon - lon) * 0.94, o.lat - lat) < 0.16)) continue;
      out.push({ lon, lat, text: `${level.toLocaleString('pt-BR')} m` });
    }
  }
  return out;
}

/** Isóbaras aparecem com a opção ligada ou quando a pressão é uma das camadas. */
export const showIsobars = (s: MapState) => s.isobars || s.a === 'pres' || s.b === 'pres';
