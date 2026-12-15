export type RegionId = 'es' | 'rj';

export type Region = {
  id: RegionId;
  short: string; // ES, RJ
  name: string;
  base: string; // pasta dos dados
  box: { west: number; east: number; south: number; north: number }; // área com dados
  maxBounds: [[number, number], [number, number]];
  sstRange: [number, number]; // escala padrão da temperatura (°C)
};

export const REGIONS: Record<RegionId, Region> = {
  es: {
    id: 'es',
    short: 'ES',
    name: 'Espírito Santo',
    base: './data/',
    box: { west: -41.25, east: -36, south: -21.9, north: -17.9 },
    maxBounds: [[-42.5, -23], [-35, -17]],
    sstRange: [24.5, 28.2],
  },
  rj: {
    id: 'rj',
    short: 'RJ',
    name: 'Rio de Janeiro',
    base: './data/rj/',
    box: { west: -45, east: -39.5, south: -25, north: -21 },
    maxBounds: [[-46.5, -26.2], [-38.2, -20]],
    sstRange: [19, 27.5], // ressurgência de Cabo Frio traz água bem mais fria
  },
};

export const REGION_KEY = 'mar-aberto.region';

export function initialRegion(): RegionId {
  if (typeof window === 'undefined') return 'es';
  const q = new URLSearchParams(window.location.search).get('r');
  if (q === 'es' || q === 'rj') return q;
  try {
    const s = localStorage.getItem(REGION_KEY);
    if (s === 'es' || s === 'rj') return s;
  } catch {}
  return 'es';
}
