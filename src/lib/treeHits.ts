/** Aciertos en el árbol: color de cada jugada propia según las últimas veces que la jugaste (estudio y partidas). */

/** Cuántas veces recientes cuentan y cuántas hacen falta como mínimo para dar un porcentaje. */
export const RECENT = 10;
export const MIN_TIMES = 3;

/** Paradas del degradado: 0, 25, 50, 75 y 100 %. Los colores (claro y oscuro) están en index.css. */
const STOPS = [0, 25, 50, 75, 100];

/** % de acierto de las últimas veces (la más reciente primero, 1 = acierto); undefined = sin datos. */
export function recentPct(results: readonly number[] | undefined): number | undefined {
  const last = results?.slice(0, RECENT) ?? [];
  if (last.length < MIN_TIMES) return undefined;
  return (last.filter(Boolean).length / last.length) * 100;
}

/** Color CSS de un porcentaje, mezclando las dos paradas vecinas. */
export function hitColor(pct: number | undefined): string {
  if (pct === undefined) return 'var(--hit-none)';
  const i = Math.max(1, STOPS.findIndex((s) => s >= pct));
  const mix = Math.round(((pct - STOPS[i - 1]) / (STOPS[i] - STOPS[i - 1])) * 100);
  return `color-mix(in srgb, var(--hit-${STOPS[i]}) ${mix}%, var(--hit-${STOPS[i - 1]}))`;
}
