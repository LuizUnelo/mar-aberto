// Grade regular em lat/lon. Linhas do sul para o norte, colunas do oeste para o leste.
export type Grid = {
  lat0: number;
  lat1: number;
  lon0: number;
  lon1: number;
  nlat: number;
  nlon: number;
  data: Float32Array; // NaN = sem dado (terra, nuvem)
};

export async function gunzipBase64(b64: string): Promise<Uint8Array> {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const stream = new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Converte bytes quantizados (255 = sem dado) em valores reais. */
export function dequantize(
  bytes: Uint8Array,
  decode: (q: number) => number,
  start = 0,
  length = bytes.length - start,
): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const q = bytes[start + i];
    out[i] = q === 255 ? NaN : decode(q);
  }
  return out;
}

export function inside(g: Grid, lat: number, lon: number): boolean {
  return lat >= g.lat0 && lat <= g.lat1 && lon >= g.lon0 && lon <= g.lon1;
}

/** Valor no ponto por interpolação bilinear; ignora vizinhos sem dado. */
export function sample(g: Grid, lat: number, lon: number): number {
  if (!inside(g, lat, lon)) return NaN;
  const fy = ((lat - g.lat0) / (g.lat1 - g.lat0)) * (g.nlat - 1);
  const fx = ((lon - g.lon0) / (g.lon1 - g.lon0)) * (g.nlon - 1);
  const y0 = Math.floor(fy);
  const x0 = Math.floor(fx);
  const y1 = Math.min(y0 + 1, g.nlat - 1);
  const x1 = Math.min(x0 + 1, g.nlon - 1);
  const ty = fy - y0;
  const tx = fx - x0;
  const pts: [number, number][] = [
    [g.data[y0 * g.nlon + x0], (1 - tx) * (1 - ty)],
    [g.data[y0 * g.nlon + x1], tx * (1 - ty)],
    [g.data[y1 * g.nlon + x0], (1 - tx) * ty],
    [g.data[y1 * g.nlon + x1], tx * ty],
  ];
  let sum = 0;
  let wsum = 0;
  for (const [v, w] of pts) {
    if (!Number.isNaN(v)) {
      sum += v * w;
      wsum += w;
    }
  }
  return wsum > 0.25 ? sum / wsum : NaN;
}

export function stats(g: Grid): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const v of g.data) {
    if (Number.isNaN(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { min, max };
}

/** Histograma de 24 faixas, para o controle de faixa. */
export function histogram(g: Grid, min: number, max: number, bins = 24, log = false): number[] {
  const h = new Array(bins).fill(0);
  const f = (v: number) => (log ? Math.log10(v) : v);
  const a = f(min);
  const b = f(max);
  for (const v of g.data) {
    if (Number.isNaN(v) || v <= 0 && log) continue;
    const t = (f(v) - a) / (b - a);
    if (t < 0 || t > 1) continue;
    h[Math.min(bins - 1, Math.floor(t * bins))]++;
  }
  const top = Math.max(...h, 1);
  return h.map((x) => x / top);
}

/** Isolinhas por marching squares. Devolve segmentos [lon,lat][] por nível. */
export function contours(g: Grid, levels: number[]): { level: number; lines: [number, number][][] }[] {
  const dx = (g.lon1 - g.lon0) / (g.nlon - 1);
  const dy = (g.lat1 - g.lat0) / (g.nlat - 1);
  const at = (x: number, y: number) => g.data[y * g.nlon + x];
  const out: { level: number; lines: [number, number][][] }[] = [];
  for (const level of levels) {
    const lines: [number, number][][] = [];
    for (let y = 0; y < g.nlat - 1; y++) {
      for (let x = 0; x < g.nlon - 1; x++) {
        const v = [at(x, y), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1)];
        if (v.some(Number.isNaN)) continue;
        const c = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
        const cross: [number, number][] = [];
        for (let k = 0; k < 4; k++) {
          const a = v[k];
          const b = v[(k + 1) % 4];
          if ((a < level) !== (b < level)) {
            const t = (level - a) / (b - a);
            const [ax, ay] = c[k];
            const [bx, by] = c[(k + 1) % 4];
            cross.push([g.lon0 + (ax + (bx - ax) * t) * dx, g.lat0 + (ay + (by - ay) * t) * dy]);
          }
        }
        if (cross.length === 2) lines.push(cross);
        if (cross.length === 4) lines.push([cross[0], cross[1]], [cross[2], cross[3]]);
      }
    }
    out.push({ level, lines });
  }
  return out;
}

/** Amplia uma grade grossa por interpolação bilinear (para isóbaras e campos de vento suaves). */
export function upsample(g: Grid, factor: number): Grid {
  const nlat = (g.nlat - 1) * factor + 1;
  const nlon = (g.nlon - 1) * factor + 1;
  const data = new Float32Array(nlat * nlon);
  for (let y = 0; y < nlat; y++) {
    const lat = g.lat0 + ((g.lat1 - g.lat0) * y) / (nlat - 1);
    for (let x = 0; x < nlon; x++) {
      const lon = g.lon0 + ((g.lon1 - g.lon0) * x) / (nlon - 1);
      data[y * nlon + x] = sample(g, lat, lon);
    }
  }
  return { ...g, nlat, nlon, data };
}
