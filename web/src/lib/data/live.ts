import { dequantize, gunzipBase64, type Grid } from '../grid';
import type { Currents, DatedGrid, Forecast, Source } from './types';

/**
 * Dados gravados pelo robô (worker/collect.py) em public/data:
 *   index.json, days/AAAA-MM-DD.json, wx.json, depth.json, land.json.
 * Sem index.json (prévia publicada no claude.ai) cai no retrato fixo em data/snapshot.
 */

type Packed = { lat0: number; lat1: number; lon0: number; lon1: number; nlat: number; nlon: number; b64: string; time?: string; source?: string };
type PSst = Packed & { offset: number; scale: number };
type PChl = Packed & { logMin: number; logScale: number };
type PCur = Packed & { offset: number; scale: number };
type PWx = Packed & { t0: string; dt_h: number; nt: number; vars: { name: string; offset: number; scale: number }[] };

export type LayerMeta = { source: string; time: string };
export type DayEntry = { date: string; sst?: LayerMeta; chl?: LayerMeta; cur?: LayerMeta };
export type Index = {
  base: string; // pasta da região
  mode: 'live' | 'snapshot';
  updatedAt: string;
  today: string;
  days: DayEntry[];
  wx: { t0: string; nt: number; dt_h: number } | null;
};

export type Sourced<T> = T & { source: string };
export type DayData = { sst: Sourced<DatedGrid>; chl: Sourced<DatedGrid>; cur: Sourced<Currents> };

const box = (p: Packed) => ({ lat0: p.lat0, lat1: p.lat1, lon0: p.lon0, lon1: p.lon1, nlat: p.nlat, nlon: p.nlon });

async function getJSON<T>(name: string, fresh = false): Promise<T> {
  const r = await fetch(name, fresh ? { cache: 'no-store' } : undefined);
  if (!r.ok) throw new Error(`Não foi possível carregar ${name} (${r.status})`);
  return r.json() as Promise<T>;
}

async function decodeSst(p: PSst): Promise<Sourced<DatedGrid>> {
  const b = await gunzipBase64(p.b64);
  return { ...box(p), data: dequantize(b, (q) => p.offset + q * p.scale), validAt: p.time!, source: p.source ?? 'satélite (NASA MUR)' };
}
async function decodeChl(p: PChl): Promise<Sourced<DatedGrid>> {
  const b = await gunzipBase64(p.b64);
  return { ...box(p), data: dequantize(b, (q) => 10 ** (p.logMin + q * p.logScale)), validAt: p.time!, source: p.source ?? 'satélite' };
}
async function decodeCur(p: PCur): Promise<Sourced<Currents>> {
  const b = await gunzipBase64(p.b64);
  const n = p.nlat * p.nlon;
  const dec = (q: number) => p.offset + q * p.scale;
  return { validAt: p.time!, source: p.source ?? 'modelo', u: { ...box(p), data: dequantize(b, dec, 0, n) }, v: { ...box(p), data: dequantize(b, dec, n, n) } };
}
async function decodeWx(p: PWx): Promise<Forecast> {
  const b = await gunzipBase64(p.b64);
  const n = p.nlat * p.nlon;
  const per = p.nt * n;
  const t0 = Date.parse(p.t0);
  const times = Array.from({ length: p.nt }, (_, i) => new Date(t0 + i * p.dt_h * 3600e3).toISOString());
  const series = (name: string): Grid[] => {
    const k = p.vars.findIndex((v) => v.name === name);
    const { offset, scale } = p.vars[k];
    return times.map((_, t) => ({ ...box(p), data: dequantize(b, (q) => offset + q * scale, k * per + t * n, n) }));
  };
  return { times, u: series('u'), v: series('v'), pressure: series('p'), waveHeight: series('hs'), wavePeriod: series('tp'), waveDir: series('dp') };
}

export async function loadIndex(base: string): Promise<Index> {
  try {
    const ix = await getJSON<Omit<Index, 'mode' | 'base'>>(`${base}index.json?t=${Date.now()}`, true);
    return { ...ix, base, mode: 'live' };
  } catch (e) {
    if (base !== './data/') throw new Error('Os dados deste litoral ainda estão sendo preparados. Tente de novo em alguns minutos.');
    // prévia sem robô: um dia só, o do retrato
    const sst = await getJSON<PSst>('./data/snapshot/sst.json');
    const day = sst.time!.slice(0, 10);
    return {
      base,
      mode: 'snapshot',
      updatedAt: '2026-12-02T12:00:00Z',
      today: day,
      days: [{ date: day, sst: { source: 'satélite (NASA MUR)', time: sst.time! }, chl: { source: 'satélite', time: day }, cur: { source: 'modelo', time: day } }],
      wx: null,
    };
  }
}

const cache = new Map<string, Promise<unknown>>();
function memo<T>(key: string, fn: () => Promise<T>): Promise<T> {
  let p = cache.get(key) as Promise<T> | undefined;
  if (!p) {
    p = fn().catch((e) => {
      cache.delete(key);
      throw e;
    });
    cache.set(key, p);
  }
  return p;
}

type DayFile = { sst?: PSst; chl?: PChl; cur?: PCur };

function dayFile(ix: Index, date: string): Promise<DayFile> {
  if (ix.mode === 'snapshot') {
    return memo('snap', async () => ({
      sst: await getJSON<PSst>('./data/snapshot/sst.json'),
      chl: await getJSON<PChl>('./data/snapshot/chl.json'),
      cur: await getJSON<PCur>('./data/snapshot/cur.json'),
    }));
  }
  return memo(`${ix.base}${ix.updatedAt}/day/${date}`, () => getJSON<DayFile>(`${ix.base}days/${date}.json?v=${encodeURIComponent(ix.updatedAt)}`));
}

/** Dia com a camada: o próprio, senão o mais próximo antes dele, senão o mais próximo depois. */
function dayWith(ix: Index, date: string, key: 'sst' | 'chl' | 'cur'): string | null {
  const have = ix.days.filter((d) => d[key]).map((d) => d.date);
  if (!have.length) return null;
  if (have.includes(date)) return date;
  const before = have.filter((d) => d < date);
  return before.length ? before[before.length - 1] : have[0];
}

export async function loadDay(ix: Index, date: string): Promise<DayData> {
  const pick = async <K extends 'sst' | 'chl' | 'cur'>(key: K) => {
    const d = dayWith(ix, date, key);
    if (!d) throw new Error(`Ainda não há dados de ${key === 'sst' ? 'temperatura' : key === 'chl' ? 'clorofila' : 'correntes'}.`);
    const f = await dayFile(ix, d);
    return f[key]!;
  };
  const [s, c, u] = await Promise.all([pick('sst'), pick('chl').catch(() => null), pick('cur').catch(() => null)]);
  const sst = await decodeSst(s as PSst);
  const chl = c ? await decodeChl(c as PChl) : { ...sst, data: sst.data.map(() => NaN), source: 'sem dado' };
  const empty = { ...box(s as PSst), data: new Float32Array((s as PSst).nlat * (s as PSst).nlon).fill(NaN) };
  const cur = u ? await decodeCur(u as PCur) : { validAt: sst.validAt, source: 'sem dado', u: empty, v: empty };
  return { sst, chl, cur };
}

export function loadForecast(ix: Index): Promise<Forecast> {
  if (ix.mode === 'snapshot' || !ix.wx) return memo('snap-wx', async () => decodeWx(await getJSON<PWx>('./data/snapshot/wx.json')));
  return memo(`${ix.base}${ix.updatedAt}/wx`, async () => decodeWx(await getJSON<PWx>(`${ix.base}wx.json?v=${encodeURIComponent(ix.updatedAt)}`)));
}

export const loadDepth = (base: string) =>
  memo(`${base}depth`, async () => {
    const p = await getJSON<Packed>(`${base}depth.json`);
    const b = await gunzipBase64(p.b64);
    return { ...box(p), data: dequantize(b, (q) => (q / 3.5) ** 2) } as Grid;
  });

export const loadLand = (base: string) => memo(`${base}land`, () => getJSON<GeoJSON.FeatureCollection>(`${base}land.json`));

/** Data local (Brasília) de um instante ISO. */
export const localDate = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

/** Todos os dias que o seletor mostra: os do índice e os da previsão. */
export function allDays(ix: Index, fc: Forecast | null): { date: string; kind: 'satélite' | 'previsão' }[] {
  const set = new Map<string, 'satélite' | 'previsão'>();
  for (const d of ix.days) set.set(d.date, [d.sst, d.chl].some((m) => m?.source.startsWith('satélite')) ? 'satélite' : 'previsão');
  for (const t of fc?.times ?? []) {
    const d = localDate(t);
    if (!set.has(d)) set.set(d, 'previsão');
  }
  return [...set].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, kind]) => ({ date, kind }));
}

export const SOURCES: Source[] = [
  { name: 'Temperatura da superfície', url: 'https://podaac.jpl.nasa.gov/MEaSUREs-MUR', credit: 'NASA JPL MUR SST, via NOAA CoastWatch ERDDAP' },
  { name: 'Clorofila, correntes, temperatura prevista', url: 'https://marine.copernicus.eu', credit: 'Gerado com informações do Copernicus Marine Service da UE' },
  { name: 'Vento e pressão', url: 'https://www.ncei.noaa.gov/products/weather-climate-models/global-forecast', credit: 'NOAA GFS, via PacIOOS ERDDAP' },
  { name: 'Ondas', url: 'https://polar.ncep.noaa.gov/waves/', credit: 'NOAA WaveWatch III, via PacIOOS ERDDAP' },
  { name: 'Profundidade', url: 'https://www.gebco.net/', credit: 'GEBCO Compilation Group, GEBCO Grid (via NOAA ERDDAP)' },
  { name: 'Linha de costa', url: 'https://github.com/simonepri/geo-maps', credit: 'geo-maps earth-lands (dados OpenStreetMap, ODbL)' },
];
