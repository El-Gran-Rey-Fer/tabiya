/** Un toque en − o + sobre la jugada: de una en una, entre la 1 y la 99. */
export const stepDepth = (n: number, dir: 1 | -1) => Math.min(99, Math.max(1, n + dir));

/**
 * Un toque en − o + sobre la frecuencia: de centésima en centésima por debajo del 0,1 %, de décima en décima hasta
 * el 1 %, de medio en medio hasta el 5 %, de uno en uno hasta el 20 % y de cinco en cinco después.
 */
export function stepShare(pct: number, dir: 1 | -1): number {
  const below = dir === 1 ? pct : pct - 0.001;
  const step = below < 0.1 ? 0.01 : below < 1 ? 0.1 : below < 5 ? 0.5 : below < 20 ? 1 : 5;
  return Math.min(100, Math.max(0.01, Math.round((pct + dir * step) * 100) / 100));
}

/** El % que entra, con los decimales que hagan falta para que no salga un 0 que no es: 0,3 · 0,06 · 12,5. */
export function shareText(inside: number, total: number, locale: string): string {
  const pct = (100 * inside) / total;
  return pct.toLocaleString(locale, pct > 0 && pct < 1 ? { maximumSignificantDigits: 2 } : { maximumFractionDigits: 1 });
}
