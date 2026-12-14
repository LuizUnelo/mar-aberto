// Paletas abertas (cmocean, licença MIT; turbo, Apache 2.0). Mesmas paradas de replica/design/tokens.json.
export const PALETTES = {
  turbo: ['#30123b', '#4559cb', '#3e9bfe', '#19d5cd', '#46f884', '#a4fc3c', '#e1dd37', '#fea431', '#f05b12', '#c32503', '#7a0403'],
  thermal: ['#042333', '#19337c', '#563b9c', '#83508f', '#b15f82', '#df7064', '#f99341', '#f9c641', '#e8fa5b'],
  algae: ['#d7f9d0', '#afdda2', '#84c47a', '#50ad59', '#129450', '#0d7748', '#185b3b', '#193f29', '#122414'],
  speed: ['#fffdcd', '#e9d889', '#c9ba45', '#98a512', '#5f920c', '#277b23', '#0b5f2d', '#184026', '#172313'],
  balance: ['#181c43', '#2548b0', '#3888ba', '#98bac5', '#f1eceb', '#d7a290', '#bf573a', '#8d1029', '#3c0912'],
  deep: ['#fdfecc', '#bbe6ac', '#78cea3', '#55aea3', '#488e9e', '#3f6e97', '#404c8b', '#3b315a', '#281a2c'],
} as const;

export type PaletteName = keyof typeof PALETTES;

const cache = new Map<PaletteName, Uint8ClampedArray>();

/** Tabela de 256 cores RGB pré-calculada para cada paleta. */
export function lut(name: PaletteName): Uint8ClampedArray {
  const hit = cache.get(name);
  if (hit) return hit;
  const stops = PALETTES[name].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  const out = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = (i / 255) * (stops.length - 1);
    const k = Math.min(Math.floor(t), stops.length - 2);
    const f = t - k;
    for (let c = 0; c < 3; c++) out[i * 3 + c] = stops[k][c] + (stops[k + 1][c] - stops[k][c]) * f;
  }
  cache.set(name, out);
  return out;
}

export function cssGradient(name: PaletteName): string {
  return `linear-gradient(90deg, ${PALETTES[name].join(', ')})`;
}
