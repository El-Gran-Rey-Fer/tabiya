import { t } from '../i18n';
// Estadísticas de un repertorio a partir de tus partidas y tus repasos.

import { outcome } from './games';
import type { StoredGame } from './gamesStore';
import { openingName } from './openings';
import { pathTo, type Tree } from './tree';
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
export const score = (t: Pick<Tally, 'win' | 'draw' | 'loss'>) => { const n = t.win + t.draw + t.loss; return n ? Math.round(((t.win + t.draw / 2) / n) * 100) : undefined; };
/** El servidor cuenta el libro en medias jugadas (plies); a Fer se le enseña en jugadas completas. */
export const bookMoves = (plies: number) => plies / 2;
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

/**
 * Nombre de la apertura de una partida: el último nombre conocido por el camino
 * del repertorio hasta donde se salió (sin leer el PGN, que no se descarga).
 */
export function gameOpening(g: StoredGame, tree: Tree): string {
  const id = g.deviation ? tree.canonical.get(g.deviation.epd) : undefined;
  if (id === undefined) return t('stats.sinNombre');
  const epds = [tree.root.epd, ...pathTo(tree, id).map((n) => n.epd)];
  return openingName(epds) ?? t('stats.sinNombre');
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

export function repertoireStats(games: StoredGame[], tree: Tree): RepStats {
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
    const name = gameOpening(g, tree);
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

// --- Progreso en el tiempo --------------------------------------------------

export type Period = 'quarter' | 'season' | 'year';
export const PERIODS: Period[] = ['quarter', 'season', 'year'];
export const periodLabel = (p: Period) => t(`periodo.${p}`);

/** Periodo de una fecha AAAA-MM-DD: "2025 T1", "2024-25" (temporada de septiembre a agosto) o "2025". */
export function periodOf(date: string, p: Period): { key: string; label: string } {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  if (p === 'year') return { key: `${y}`, label: `${y}` };
  if (p === 'quarter') { const q = Math.ceil(m / 3); return { key: `${y}-${q}`, label: t('stats.trimestre', { year: y, q }) }; }
  const start = m >= 9 ? y : y - 1;
  return { key: `${start}`, label: `${start}-${String((start + 1) % 100).padStart(2, '0')}` };
}

/** Etiqueta de un periodo a partir de su clave ("2025-1", "2024" o "2025"), la que da `periodOf` y el servidor. */
export function periodLabelOf(key: string, p: Period): string {
  if (p === 'quarter') { const [year, q] = key.split('-'); return t('stats.trimestre', { year: Number(year), q: Number(q) }); }
  if (p === 'season') { const start = Number(key); return `${start}-${String((start + 1) % 100).padStart(2, '0')}`; }
  return key;
}

export interface ProgressPoint { key: string; label: string; games: number; minePct: number; bookMoves: number; score: number | undefined }

/** Por periodo: % de partidas en las que te saliste tú, jugadas en el libro de media y puntuación. */
export function progress(games: StoredGame[], p: Period): ProgressPoint[] {
  const by = new Map<string, { label: string; games: StoredGame[] }>();
  for (const g of games) {
    if (!g.deviation || !g.played_at) continue;
    const { key, label } = periodOf(g.played_at, p);
    if (!by.has(key)) by.set(key, { label, games: [] });
    by.get(key)!.games.push(g);
  }
  return [...by.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, { label, games: gs }]) => {
    const t = tally();
    for (const g of gs) add(t, g);
    const mine = gs.filter((g) => g.deviation!.kind === 'mine').length;
    const book = gs.reduce((s, g) => s + g.deviation!.bookPlies, 0) / gs.length / 2;
    return { key, label, games: gs.length, minePct: Math.round((mine / gs.length) * 100), bookMoves: Math.round(book * 10) / 10, score: score(t) };
  });
}
