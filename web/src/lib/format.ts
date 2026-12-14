// Formatação em pt-BR. Números com vírgula, unidades sempre junto.
const nf = (d: number) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });

export const num = (v: number, d = 1) => (Number.isFinite(v) ? nf(d).format(v) : '—');

export const MS_TO_KN = 1.943844;

const POINTS = ['N', 'NNE', 'NE', 'ENE', 'L', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
export const compass = (deg: number) => POINTS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

/** Direção para onde a corrente vai (convenção oceanográfica). */
export const toDir = (u: number, v: number) => ((Math.atan2(u, v) * 180) / Math.PI + 360) % 360;
/** Direção de onde o vento vem (convenção meteorológica). */
export const fromDir = (u: number, v: number) => ((Math.atan2(-u, -v) * 180) / Math.PI + 360) % 360;

export function coord(lat: number, lon: number): string {
  const part = (v: number, pos: string, neg: string) => {
    const a = Math.abs(v);
    const d = Math.floor(a);
    const m = (a - d) * 60;
    return `${d}°${nf(2).format(m).padStart(5, '0')}′ ${v >= 0 ? pos : neg}`;
  };
  return `${part(lat, 'N', 'S')} · ${part(lon, 'L', 'O')}`;
}

const TZ = 'America/Sao_Paulo';
export function hourLabel(iso: string): string {
  const d = new Date(iso);
  const wd = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: TZ }).format(d).replace('.', '');
  const h = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', hour12: false, timeZone: TZ }).format(d);
  return `${wd} ${h}h`;
}

export function dayLabel(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: TZ }).format(new Date(iso));
}

/** Distância em milhas náuticas e rumo verdadeiro entre dois pontos. */
export function rangeBearing(lat1: number, lon1: number, lat2: number, lon2: number) {
  const r = Math.PI / 180;
  const dφ = (lat2 - lat1) * r;
  const dλ = (lon2 - lon1) * r;
  const a = Math.sin(dφ / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dλ / 2) ** 2;
  const nm = 2 * 3440.065 * Math.asin(Math.sqrt(a));
  const y = Math.sin(dλ) * Math.cos(lat2 * r);
  const x = Math.cos(lat1 * r) * Math.sin(lat2 * r) - Math.sin(lat1 * r) * Math.cos(lat2 * r) * Math.cos(dλ);
  return { nm, bearing: ((Math.atan2(y, x) / r) + 360) % 360 };
}
