import { inside, sample, upsample, type Grid } from './grid';
import { lut, type PaletteName } from './palettes';
import { toDir } from './format';

export type FieldStyle = { palette: PaletteName; min: number; max: number; log?: boolean };

/**
 * Desenha a grade como imagem PNG (data URL) para a fonte "image" do MapLibre.
 * Valores fora da faixa escolhida ficam com a cor da ponta e meio apagados,
 * para a faixa que interessa saltar aos olhos.
 */
export type FieldCanvas = { canvas: HTMLCanvasElement; west: number; east: number; north: number; south: number };

export function fieldImage(g: Grid, s: FieldStyle, smooth = 1): { url: string; coords: [number, number][] } {
  const f = fieldCanvas(g, s, smooth);
  return {
    url: f.canvas.toDataURL('image/png'),
    coords: [[f.west, f.north], [f.east, f.north], [f.east, f.south], [f.west, f.south]],
  };
}

/** Mesma imagem da grade, como canvas, para o desenho sem WebGL. */
export function fieldCanvas(g: Grid, s: FieldStyle, smooth = 1): FieldCanvas {
  const grid = smooth > 1 ? upsample(g, smooth) : g;
  const { nlat, nlon, data } = grid;
  const canvas = document.createElement('canvas');
  canvas.width = nlon;
  canvas.height = nlat;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(nlon, nlat);
  const table = lut(s.palette);
  const f = (v: number) => (s.log ? Math.log10(Math.max(v, 1e-6)) : v);
  const a = f(s.min);
  const b = f(s.max);
  for (let y = 0; y < nlat; y++) {
    const row = nlat - 1 - y; // imagem de cima (norte) para baixo
    for (let x = 0; x < nlon; x++) {
      const v = data[y * nlon + x];
      const o = (row * nlon + x) * 4;
      if (Number.isNaN(v)) {
        img.data[o + 3] = 0;
        continue;
      }
      let t = (f(v) - a) / (b - a);
      const out = t < 0 || t > 1;
      t = Math.min(1, Math.max(0, t));
      const k = Math.round(t * 255) * 3;
      img.data[o] = table[k];
      img.data[o + 1] = table[k + 1];
      img.data[o + 2] = table[k + 2];
      img.data[o + 3] = out ? 150 : 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // meia célula para fora: a grade marca centros de célula
  const hy = (grid.lat1 - grid.lat0) / (nlat - 1) / 2;
  const hx = (grid.lon1 - grid.lon0) / (nlon - 1) / 2;
  return { canvas, west: grid.lon0 - hx, east: grid.lon1 + hx, north: grid.lat1 + hy, south: grid.lat0 - hy };
}

/** Pontos de seta numa malha regular, com direção (para onde vai) e intensidade. */
export function arrowFeatures(
  u: Grid,
  v: Grid,
  stepDeg: number,
  scale: number, // converte para a unidade exibida
  mask?: Grid,
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (let lat = u.lat0 + stepDeg / 2; lat <= u.lat1; lat += stepDeg) {
    for (let lon = u.lon0 + stepDeg / 2; lon <= u.lon1; lon += stepDeg) {
      if (mask && inside(mask, lat, lon) && Number.isNaN(sample(mask, lat, lon))) continue;
      const a = sample(u, lat, lon);
      const b = sample(v, lat, lon);
      if (Number.isNaN(a) || Number.isNaN(b)) continue;
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [lon, lat] },
        properties: { dir: toDir(a, b), speed: Math.hypot(a, b) * scale },
      });
    }
  }
  return { type: 'FeatureCollection', features };
}

/** Setas de onda a partir da direção de origem (graus) e altura. */
export function waveArrowFeatures(dir: Grid, hs: Grid, stepDeg: number): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (let lat = dir.lat0 + stepDeg / 2; lat <= dir.lat1; lat += stepDeg) {
    for (let lon = dir.lon0 + stepDeg / 2; lon <= dir.lon1; lon += stepDeg) {
      // direção é circular: usa o vizinho mais próximo em vez de interpolar
      const y = Math.round(((lat - dir.lat0) / (dir.lat1 - dir.lat0)) * (dir.nlat - 1));
      const x = Math.round(((lon - dir.lon0) / (dir.lon1 - dir.lon0)) * (dir.nlon - 1));
      const d = dir.data[y * dir.nlon + x];
      const h = sample(hs, lat, lon);
      if (Number.isNaN(d) || Number.isNaN(h)) continue;
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [lon, lat] },
        properties: { dir: (d + 180) % 360, speed: h },
      });
    }
  }
  return { type: 'FeatureCollection', features };
}

/** Ícone de seta desenhado no próprio navegador (sem sprites externos). */
export function arrowIcon(color: string, outline: string): ImageData {
  const S = 48;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.translate(S / 2, S / 2);
  ctx.beginPath();
  ctx.moveTo(0, -18);
  ctx.lineTo(9, -4);
  ctx.lineTo(3, -4);
  ctx.lineTo(3, 18);
  ctx.lineTo(-3, 18);
  ctx.lineTo(-3, -4);
  ctx.lineTo(-9, -4);
  ctx.closePath();
  ctx.lineWidth = 3;
  ctx.strokeStyle = outline;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
  return ctx.getImageData(0, 0, S, S);
}

export function linesToGeoJSON(sets: { level: number; lines: [number, number][][] }[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: sets.map(({ level, lines }) => ({
      type: 'Feature',
      geometry: { type: 'MultiLineString', coordinates: lines },
      properties: { level },
    })),
  };
}
