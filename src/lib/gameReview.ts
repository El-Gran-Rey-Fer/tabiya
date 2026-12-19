// Partidas como repaso: de una partida ya jugada, qué jugadas tuyas del libro cuentan como acertadas
// y cuál (a lo sumo una) como fallada. Función pura: no toca la red ni la fecha de hoy.

import type { Color, Repertoire } from './repertoire';
import { reviewFailures, type PositionsRow, type ReviewFailure } from './gamesStore';

/** Una jugada tuya del libro que jugaste en la partida, en el repertorio al que se apunta el repaso. */
export interface GameHit { gameId: string; repId: string; epd: string; to: string; san: string; at: Date }

export interface GameReviewInput {
  gameId: string;
  /** Tu color en la partida */
  color: Color;
  /** Cuándo se jugó (fecha de la partida) */
  at: Date;
  /** Ritmo de la partida. No filtra al procesar: se procesan todas y el ajuste de ritmos filtra al contar */
  speed?: string | null;
  /** Posiciones y jugadas de la partida */
  positions: Pick<PositionsRow, 'epds' | 'sans'>;
  /** Todos tus repertorios: los de tu color son el libro; los demás sirven para reconocer transposiciones */
  reps: { id: string; rep: Repertoire }[];
}

export interface GameReview { hits: GameHit[]; failures: ReviewFailure[] }

const sortById = <T extends { id: string }>(list: T[]) => [...list].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/**
 * Recorre la partida mientras estés en tu libro. Acierto: jugada tuya que está en el libro. Fallo: te sales
 * con una jugada que no está en tu libro (solo la primera: después ya no hay libro que seguir), salvo que
 * llegues a una posición que sí está en otro repertorio tuyo (transposición), que nunca es fallo. Cuenta
 * todos los ritmos: cuáles se suman a los totales lo decide el ajuste, al contar.
 */
export function gameReview(input: GameReviewInput): GameReview {
  const { gameId, color, at, positions, reps } = input;
  const book = sortById(reps.filter((r) => r.rep.color === color));
  const hits: GameHit[] = [];
  let failures: ReviewFailure[] = [];
  const done = new Set<string>();
  const first = color === 'white' ? 0 : 1;
  for (let i = first; i < positions.sans.length; i += 2) {
    const from = positions.epds[i];
    const to = positions.epds[i + 1];
    const ours = book.flatMap((r) => (r.rep.moves.get(from) ?? []).filter((m) => m.ours).map((m) => ({ id: r.id, m })));
    if (!ours.length) break; // el libro ya no dice nada aquí: se acabó
    const hit = ours.find((x) => x.m.to === to);
    if (hit) {
      const key = `${from}|${to}`;
      if (!done.has(key)) {
        done.add(key);
        hits.push({ gameId, repId: hit.id, epd: from, to, san: hit.m.san, at });
      }
      continue;
    }
    // Te sales con una jugada de fuera del libro. Si llegas a una posición que está en algún repertorio tuyo, es transposición.
    if (reps.some((r) => r.rep.positions.has(to))) continue;
    failures = reviewFailures([{ gameId, color, epd: from, played: positions.sans[i] ?? null, at }], reps);
    break;
  }
  return { hits, failures };
}
