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
