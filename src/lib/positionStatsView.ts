/** Aciertos de una jugada separados en estudio y partidas. card.successes mezcla ambos (los de partida también suben successes). */
export function positionStatsView(
  card: { successes: number; failures: number } | undefined,
  games: { ok: number; fail: number } | undefined,
) {
  const gamesOk = games?.ok ?? 0;
  const gamesTotal = games ? games.ok + games.fail : 0;
  const studyOk = Math.max(0, (card?.successes ?? 0) - gamesOk);
  const studyTotal = studyOk + (card?.failures ?? 0);
  return { studyOk, studyTotal, gamesOk, gamesTotal, totalOk: studyOk + gamesOk, total: studyTotal + gamesTotal };
}
