// Waypoints guardados no próprio aparelho. Sobem para a conta quando o login existir.
export type Conditions = {
  sst?: number;
  chl?: number;
  curKn?: number;
  curDir?: number;
  depth?: number;
  dataDate: string;
};

export type Waypoint = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  createdAt: string;
  conditions: Conditions;
};

const KEY = 'mar-aberto.waypoints.v1';
export const MAX_WAYPOINTS = 2000;

export function loadWaypoints(): Waypoint[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as Waypoint[]) : [];
    return Array.isArray(list) ? list.filter((w) => Number.isFinite(w.lat) && Number.isFinite(w.lon)) : [];
  } catch {
    return [];
  }
}

export function saveWaypoints(list: Waypoint[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    return true;
  } catch {
    return false; // navegador sem armazenamento: a lista vale só nesta visita
  }
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

const esc = (s: string) => s.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);

export function toGPX(list: Waypoint[]): string {
  const pts = list
    .map((w) => `  <wpt lat="${w.lat.toFixed(6)}" lon="${w.lon.toFixed(6)}">\n    <name>${esc(w.name)}</name>\n    <time>${w.createdAt}</time>\n  </wpt>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Mar Aberto" xmlns="http://www.topografix.com/GPX/1/1">\n${pts}\n</gpx>\n`;
}

/** Lê um GPX e devolve os waypoints válidos (até o limite). */
export function fromGPX(text: string): { name: string; lat: number; lon: number }[] {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('O arquivo não é um GPX válido.');
  return [...doc.getElementsByTagName('wpt')]
    .map((n) => ({
      lat: Number(n.getAttribute('lat')),
      lon: Number(n.getAttribute('lon')),
      name: (n.getElementsByTagName('name')[0]?.textContent ?? '').trim().slice(0, 80) || 'Ponto importado',
    }))
    .filter((w) => Math.abs(w.lat) <= 90 && Math.abs(w.lon) <= 180)
    .slice(0, MAX_WAYPOINTS);
}
