// Estadísticas de un repertorio a partir de tus partidas y tus repasos.

import { parsePgn, startingPosition } from 'chessops/pgn';
import { parseSan } from 'chessops/san';
import { outcome } from './games';
import type { StoredGame } from './gamesStore';
import { openingName } from './openings';
import { epd } from './repertoire';
import type { CardRow } from './srs';

export interface Tally { games: number; win: number; draw: number; loss: number; eloSum: number; eloN: number }
const tally = (): Tally => ({ games: 0, win: 0, draw: 0, loss: 0, eloSum: 0, eloN: 0 });
function add(t: Tally, g: StoredGame) {
  t.games++;
  const o = g.user_color ? outcome(g.result ?? undefined, g.user_color) : undefined;
  if (o) t[o]++;
  if (g.opponent_elo) { t.eloSum += g.opponent_elo; t.eloN++; }
}
/** Puntuación en %: victoria 1, tablas ½ (sobre las partidas con resultado). */
export const score = (t: Tally) => { const n = t.win + t.draw + t.loss; return n ? Math.round(((t.win + t.draw / 2) / n) * 100) : undefined; };
export const avgElo = (t: Tally) => (t.eloN ? Math.round(t.eloSum / t.eloN) : undefined);

export interface Spot { epd: string; ply: number; expected: string[]; played: Map<string, number>; tally: Tally; lastDate: string | null }

function bump(map: Map<string, Spot>, key: string, g: StoredGame) {
  const d = g.deviation!;
  let s = map.get(key);
  if (!s) { s = { epd: d.epd, ply: d.ply, expected: d.expected, played: new Map(), tally: tally(), lastDate: null }; map.set(key, s); }
  if (d.played) s.played.set(d.played, (s.played.get(d.played) ?? 0) + 1);
  add(s.tally, g);
  if (g.played_at && (!s.lastDate || g.played_at > s.lastDate)) s.lastDate = g.played_at;
}

/** Nombre de la apertura de una partida: el último nombre conocido mientras sigue en el libro. */
export function gameOpening(g: StoredGame): string {
  const [game] = parsePgn(g.pgn);
  if (!game) return 'Sin nombre';
  const start = startingPosition(game.headers);
  if (start.isErr) return 'Sin nombre';
  const pos = start.unwrap();
  const epds = [epd(pos)];
  const limit = g.deviation ? g.deviation.ply : Infinity;
  let ply = 0;
  for (const n of game.moves.mainline()) {
    if (++ply > limit) break;
    const m = parseSan(pos, n.san);
    if (!m) break;
    pos.play(m);
    epds.push(epd(pos));
  }
  return openingName(epds) ?? 'Sin nombre';
}

export interface RepStats {
  total: Tally;
  bookMovesAvg: number | undefined;
  kinds: Record<'mine' | 'gap' | 'end' | 'inside', number>;
  /** Donde te sales tú, de más a menos veces */
  mine: Spot[];
  /** Donde se sale el rival: lo que te falta en el libro */
  gaps: Spot[];
  /** Donde se acaba tu preparación */
  ends: Spot[];
  /** Resultados por apertura */
  openings: { name: string; tally: Tally }[];
}

export function repertoireStats(games: StoredGame[]): RepStats {
  const total = tally();
  const kinds = { mine: 0, gap: 0, end: 0, inside: 0 };
  const mine = new Map<string, Spot>(), gaps = new Map<string, Spot>(), ends = new Map<string, Spot>();
  const openings = new Map<string, Tally>();
  let bookSum = 0;
  for (const g of games) {
    if (!g.deviation) continue;
    add(total, g);
    const d = g.deviation;
    kinds[d.kind]++;
    bookSum += d.bookPlies;
    if (d.kind === 'mine') bump(mine, d.epd, g);
    if (d.kind === 'gap') bump(gaps, `${d.epd} ${d.played}`, g);
    if (d.kind === 'end') bump(ends, d.epd, g);
    const name = gameOpening(g);
    if (!openings.has(name)) openings.set(name, tally());
    add(openings.get(name)!, g);
  }
  const byCount = (a: Spot, b: Spot) => b.tally.games - a.tally.games || a.ply - b.ply;
  return {
    total,
    bookMovesAvg: total.games ? bookSum / total.games / 2 : undefined,
    kinds,
    mine: [...mine.values()].sort(byCount),
    gaps: [...gaps.values()].sort(byCount),
    ends: [...ends.values()].sort(byCount),
    openings: [...openings.entries()].map(([name, t]) => ({ name, tally: t })).sort((a, b) => b.tally.games - a.tally.games),
  };
}

/** Las posiciones que más te cuestan al repasar (al menos 2 intentos), por % de fallos. */
export function hardest(cards: Map<string, CardRow>, n = 10) {
  return [...cards.values()]
    .map((c) => ({ card: c, attempts: c.successes + c.failures }))
    .filter((x) => x.attempts >= 2 && x.card.failures > 0)
    .sort((a, b) => b.card.failures / b.attempts - a.card.failures / a.attempts || b.attempts - a.attempts)
    .slice(0, n);
}
