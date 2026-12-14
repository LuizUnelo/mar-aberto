import { sample } from './grid';
import type { Loaded } from '@/components/useData';

/**
 * Pontuação de pesqueiro para marlim, a partir dos dados do mapa.
 * Não é previsão de peixe: soma sinais que costumam concentrar isca e predador
 * (borda de cor, quebra de temperatura, talude, corrente, água azul e quente).
 */
export type Species = 'azul' | 'branco';

export type Spot = {
  species: Species;
  rank: number;
  lat: number;
  lon: number;
  score: number; // 0 a 100
  sst: number;
  chl: number;
  depth: number;
  curKn: number;
  chlFront: number; // 0 a 1
  sstFront: number; // 0 a 1
  reasons: string[];
};

const STEP = 0.05;
const gauss = (x: number, mu: number, sigma: number) => Math.exp(-(((x - mu) / sigma) ** 2) / 2);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** Intensidade de borda num ponto: maior variação entre vizinhos opostos, por grau. */
function frontAt(f: (lat: number, lon: number) => number, lat: number, lon: number, d: number): number {
  let best = 0;
  for (const [dy, dx] of [[1, 0], [0, 1], [0.71, 0.71], [0.71, -0.71]]) {
    const a = f(lat + dy * d, lon + dx * d);
    const b = f(lat - dy * d, lon - dx * d);
    if (Number.isFinite(a) && Number.isFinite(b)) best = Math.max(best, Math.abs(a - b) / (2 * d));
  }
  return best;
}

/** A borda mais forte num raio (em graus) em volta do ponto. */
function nearestFront(f: (lat: number, lon: number) => number, lat: number, lon: number, radius: number, d = 0.05): number {
  let best = frontAt(f, lat, lon, d);
  for (let k = 0; k < 8; k++) {
    const ang = (k * Math.PI) / 4;
    for (const r of [radius / 2, radius]) best = Math.max(best, frontAt(f, lat + Math.sin(ang) * r, lon + Math.cos(ang) * r, d));
  }
  return best;
}

export function rankSpots(d: Loaded, perSpecies = 3): Spot[] {
  const r = d.region.box;
  const BOX = { west: r.west + 0.1, east: r.east - 0.1, south: r.south + 0.1, north: r.north - 0.1 };
  const logChl = (lat: number, lon: number) => {
    const v = sample(d.chl, lat, lon);
    return v > 0 ? Math.log10(v) : NaN;
  };
  const sst = (lat: number, lon: number) => sample(d.sst, lat, lon);

  const cands: Spot[] = [];
  for (let lat = BOX.south; lat <= BOX.north; lat += STEP) {
    for (let lon = BOX.west; lon <= BOX.east; lon += STEP) {
      const t = sample(d.sst, lat, lon);
      const z = sample(d.depth, lat, lon);
      const c = sample(d.chl, lat, lon);
      const cur = sample(d.curSpeed, lat, lon);
      if (![t, z].every(Number.isFinite) || z < 120) continue;
      const hasChl = Number.isFinite(c); // sem clorofila: conta só temperatura, fundo e corrente

      // log10(clorofila) muda ~6 a 9 por grau na borda forte daqui; temperatura: passo maior (0,1°) porque a
      // composição de satélite tem listras de processamento que inventam variações curtas
      const chlFront = hasChl ? clamp01(nearestFront(logChl, lat, lon, 0.1) / 6) : 0;
      const sstFront = clamp01((nearestFront(sst, lat, lon, 0.1, 0.1) - 2) / 8);
      const front = hasChl ? Math.max(chlFront, 0.85 * sstFront) : sstFront;
      const curS = Number.isFinite(cur) ? clamp01(cur / 0.9) : 0.3;

      // marlim-branco: em cima da borda, talude raso a médio, água de 25 a 27,5 °C
      {
        const depthS = gauss(Math.log(z), Math.log(800), 0.6);
        const sstS = gauss(t, 26.6, 1.2);
        const blueSide = !hasChl ? 0.8 : c <= 0.2 ? 1 : gauss(Math.log10(c), Math.log10(0.2), 0.25);
        const s = (0.34 * front + 0.24 * depthS + 0.2 * sstS + 0.14 * curS + 0.08 * blueSide) * Math.sqrt(blueSide);
        cands.push(spot('branco', lat, lon, s, t, c, z, cur, chlFront, sstFront));
      }
      // marlim-azul: água azul e quente, talude fundo, borda por perto
      {
        const depthS = gauss(Math.log(z), Math.log(1800), 0.55);
        const sstS = clamp01((t - 25.5) / 2.5);
        const blue = !hasChl ? 0.8 : c <= 0.1 ? 1 : gauss(Math.log10(c), -1, 0.3);
        const nearFront = Math.max(hasChl ? clamp01(nearestFront(logChl, lat, lon, 0.18) / 6) : 0, 0.85 * clamp01((nearestFront(sst, lat, lon, 0.18, 0.1) - 2) / 8));
        const offshore = clamp01((z - 900) / 500); // azul fica fora da quebra: pelo menos ~1.000 m
        const s = (0.24 * nearFront + 0.24 * depthS + 0.26 * sstS + 0.14 * curS + 0.12 * blue) * Math.sqrt(blue) * offshore;
        cands.push(spot('azul', lat, lon, s, t, c, z, cur, chlFront, sstFront));
      }
    }
  }

  const out: Spot[] = [];
  for (const sp of ['branco', 'azul'] as Species[]) {
    const list = cands.filter((x) => x.species === sp).sort((a, b) => b.score - a.score);
    const picked: Spot[] = [];
    for (const x of list) {
      if (picked.some((p) => Math.hypot((p.lon - x.lon) * 0.94, p.lat - x.lat) < 0.25)) continue; // ~25 km entre pontos
      if (out.some((p) => Math.hypot((p.lon - x.lon) * 0.94, p.lat - x.lat) < 0.12)) continue; // não cobrir o ponto da outra espécie
      picked.push({ ...x, rank: picked.length + 1, reasons: reasons(x) });
      if (picked.length >= perSpecies) break;
    }
    out.push(...picked);
  }
  return out;
}

function spot(species: Species, lat: number, lon: number, s: number, sst: number, chl: number, depth: number, cur: number, chlFront: number, sstFront: number): Spot {
  return { species, rank: 0, lat, lon, score: Math.round(clamp01(s) * 100), sst, chl, depth, curKn: cur, chlFront, sstFront, reasons: [] };
}

const fmt = (v: number, d: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });

function reasons(x: Spot): string[] {
  const r: string[] = [];
  if (x.chlFront > 0.5) r.push('borda de cor forte a poucos quilômetros');
  else if (x.chlFront > 0.25) r.push('borda de cor moderada por perto');
  if (x.sstFront > 0.5) r.push('quebra de temperatura marcada');
  else if (x.sstFront > 0.25) r.push('variação de temperatura por perto');
  if (Number.isFinite(x.chl)) r.push(`${x.chl <= 0.12 ? 'água azul' : x.chl <= 0.3 ? 'água de transição' : 'água verde'} (${fmt(x.chl, 2)} mg/m³)`);
  r.push(`água a ${fmt(x.sst, 1)} °C`);
  r.push(`${fmt(Math.round(x.depth / 10) * 10, 0)} m de fundo${x.depth < 400 ? ', perto da quebra da plataforma' : x.depth < 2000 ? ', no talude' : ''}`);
  if (Number.isFinite(x.curKn)) r.push(`corrente de ${fmt(x.curKn, 1)} nó${x.curKn >= 2 ? 's' : ''}`);
  return r;
}
