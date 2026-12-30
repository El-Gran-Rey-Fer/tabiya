/** Un toque en − o + sobre la jugada: de una en una, entre la 1 y la 99. */
export const stepDepth = (n: number, dir: 1 | -1) => Math.min(99, Math.max(1, n + dir));

/** Un toque en − o + sobre la frecuencia: de medio en medio hasta el 5 %, de uno en uno hasta el 20 % y de cinco en cinco después. */
export function stepShare(pct: number, dir: 1 | -1): number {
  const below = dir === 1 ? pct : pct - 0.001;
  const step = below < 5 ? 0.5 : below < 20 ? 1 : 5;
  return Math.min(100, Math.max(0.5, Math.round((pct + dir * step) * 10) / 10));
}
