/**
 * Lê uma latitude ou longitude escrita do jeito que o pescador escreve:
 * "-20.307", "20,307 S", "20 18,42 S", "20°18'25\" S", "39°41.07′ O".
 * Hemisfério: N/S para latitude; L/E/O/W para longitude. Sem letra, vale o sinal.
 */
export function parseCoord(input: string, kind: 'lat' | 'lon'): { value: number } | { error: string } {
  let s = input.trim().toUpperCase().replace(/,/g, '.');
  if (!s) return { error: 'Preencha este campo.' };
  let sign = 1;
  const hemi = s.match(/[NSLEOW]\s*$/);
  if (hemi) {
    const h = hemi[0].trim();
    if (kind === 'lat' && !'NS'.includes(h)) return { error: 'Use N ou S na latitude.' };
    if (kind === 'lon' && !'LEOW'.includes(h)) return { error: 'Use L ou O na longitude.' };
    if (h === 'S' || h === 'O' || h === 'W') sign = -1;
    s = s.slice(0, hemi.index).trim();
  }
  if (s.startsWith('-')) {
    sign *= -1;
    s = s.slice(1);
  }
  const parts = s.split(/[°º'′"″\s]+/).filter(Boolean).map(Number);
  if (!parts.length || parts.length > 3 || parts.some((n) => !Number.isFinite(n) || n < 0)) {
    return { error: 'Formato não reconhecido. Ex.: 20°18,42′ S' };
  }
  const [d, m = 0, sec = 0] = parts;
  if (parts.length > 1 && !Number.isInteger(d)) return { error: 'Com minutos, os graus devem ser inteiros.' };
  if (m >= 60) return { error: 'Minutos vão de 0 a 59,99.' };
  if (sec >= 60) return { error: 'Segundos vão de 0 a 59,99.' };
  const value = sign * (d + m / 60 + sec / 3600);
  const lim = kind === 'lat' ? 90 : 180;
  if (Math.abs(value) > lim) return { error: kind === 'lat' ? 'Latitude vai até 90°.' : 'Longitude vai até 180°.' };
  return { value };
}
