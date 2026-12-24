/** Aciertos y fallos de una jugada contados por origen en el historial (estudio: review, learn, drill; partidas: game). */
export interface MoveTotals { studyOk: number; studyFail: number; gameOk: number; gameFail: number }

/** Aciertos de una jugada separados en estudio y partidas. Sin totales del servidor (sin conexión) se usa la tarjeta como estudio. */
export function positionStatsView(
  card: { successes: number; failures: number } | undefined,
  totals: MoveTotals | undefined,
) {
  const studyOk = totals ? totals.studyOk : (card?.successes ?? 0);
  const studyTotal = totals ? totals.studyOk + totals.studyFail : studyOk + (card?.failures ?? 0);
  const gamesOk = totals?.gameOk ?? 0;
  const gamesTotal = totals ? totals.gameOk + totals.gameFail : 0;
  return { studyOk, studyTotal, gamesOk, gamesTotal, totalOk: studyOk + gamesOk, total: studyTotal + gamesTotal };
}

/**
 * Totales de una jugada sacados de lo cargado por posición. Una posición cargada sin esa jugada es un cero de
 * verdad (nunca la repasaste). Sin cargar todavía o con error de carga (null) no se sabe: unknown, no un cero.
 */
export function totalsLookup(
  cache: ReadonlyMap<string, ReadonlyMap<string, MoveTotals> | null>,
  epd: string,
  key: string,
): { unknown: boolean; totals: MoveTotals | undefined } {
  const loaded = cache.get(epd);
  if (!loaded) return { unknown: true, totals: undefined };
  return { unknown: false, totals: loaded.get(key) };
}

/** Suma de los totales de varias jugadas (de una misma posición), sin decir cuál. */
export function sumTotals(list: Iterable<MoveTotals>): MoveTotals {
  const sum: MoveTotals = { studyOk: 0, studyFail: 0, gameOk: 0, gameFail: 0 };
  for (const t of list) {
    sum.studyOk += t.studyOk; sum.studyFail += t.studyFail; sum.gameOk += t.gameOk; sum.gameFail += t.gameFail;
  }
  return sum;
}

/**
 * Línea de "has llegado X veces, aciertas Y %" tras responder: los mismos datos que la ficha de la jugada
 * (con partidas si están encendidas). Sin totales o sin ninguna vez, null: no se muestra nada.
 */
export function answerCountView(totals: MoveTotals | undefined, gamesOn: boolean): { ok: number; total: number; pct: number } | null {
  if (!totals) return null;
  const v = positionStatsView(undefined, totals);
  const ok = gamesOn ? v.totalOk : v.studyOk;
  const total = gamesOn ? v.total : v.studyTotal;
  if (!total) return null;
  return { ok, total, pct: Math.round((ok / total) * 100) };
}
