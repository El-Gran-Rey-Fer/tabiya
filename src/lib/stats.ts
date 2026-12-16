import { t } from '../i18n';
// Estadísticas. El cálculo vive en el servidor (stats_summary, stats_progress y study_summary), y es
// el mismo para todos tus repertorios y para cada uno: el repertorio es un filtro más. Aquí queda lo
// que se hace con lo que llega: puntuación, nombres de las aperturas y etiquetas de los periodos.

import { openingName } from './openings';
import { pathTo, type Tree } from './tree';
import { TOP, type LeakRow, type StatsOpeningRow } from './gamesStore';

/** Puntuación en %: victoria 1, tablas ½ (sobre las partidas con resultado). */
export const score = (x: { win: number; draw: number; loss: number }) => {
  const n = x.win + x.draw + x.loss;
  return n ? Math.round(((x.win + x.draw / 2) / n) * 100) : undefined;
};
/** Porcentaje entero de una parte, o undefined si no hay total. */
export const pctOf = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : undefined);
/** El servidor cuenta el libro en medias jugadas (plies); a Fer se le enseña en jugadas completas. */
export const bookMoves = (plies: number) => plies / 2;
export const avgElo = (sum: number, n: number) => (n ? Math.round(sum / n) : undefined);

/**
 * Nombre de la apertura de una partida: el último nombre conocido por el camino del
 * repertorio hasta donde se salió (sin leer el PGN, que no se descarga).
 */
export function openingOf(tree: Tree, epd: string): string {
  const id = tree.canonical.get(epd);
  if (id === undefined) return t('stats.sinNombre');
  const epds = [tree.root.epd, ...pathTo(tree, id).map((n) => n.epd)];
  return openingName(epds) ?? t('stats.sinNombre');
}

export interface OpeningResult { name: string; games: number; win: number; draw: number; loss: number; eloSum: number; eloN: number }

/** Resultados por apertura: las salidas del libro se agrupan por el nombre de la apertura (según el árbol de su repertorio). */
export function openingsTable(
  rows: StatsOpeningRow[], treeOf: (repertoireId: string) => Tree | undefined,
  other?: { games: number; win: number; draw: number; loss: number; elo_sum: number; elo_n: number },
): OpeningResult[] {
  const by = new Map<string, OpeningResult>();
  for (const r of rows) {
    const tree = treeOf(r.repertoire_id);
    const name = tree ? openingOf(tree, r.epd) : t('stats.sinNombre');
    const o = by.get(name) ?? { name, games: 0, win: 0, draw: 0, loss: 0, eloSum: 0, eloN: 0 };
    o.games += r.games; o.win += r.win; o.draw += r.draw; o.loss += r.loss; o.eloSum += r.elo_sum; o.eloN += r.elo_n;
    by.set(name, o);
  }
  const otras = t('stats.otras');
  const sorted = [...by.values()].sort((a, b) => b.games - a.games);
  // Se enseñan las TOP con más partidas; el resto, con las salidas de libro que no caben en la lista del
  // servidor, se junta en una sola fila "Otras" al final: así los totales cuadran.
  const list = sorted.filter((o) => o.name !== otras).slice(0, TOP);
  const rest = [...sorted.filter((o) => o.name !== otras).slice(TOP), ...sorted.filter((o) => o.name === otras)];
  const sum: OpeningResult = { name: otras, games: 0, win: 0, draw: 0, loss: 0, eloSum: 0, eloN: 0 };
  for (const o of rest) { sum.games += o.games; sum.win += o.win; sum.draw += o.draw; sum.loss += o.loss; sum.eloSum += o.eloSum; sum.eloN += o.eloN; }
  if (other) { sum.games += other.games; sum.win += other.win; sum.draw += other.draw; sum.loss += other.loss; sum.eloSum += other.elo_sum; sum.eloN += other.elo_n; }
  if (sum.games > 0) list.push(sum);
  return list;
}

// --- Evolución en el tiempo --------------------------------------------------

export type Period = 'month' | 'quarter';
export const PERIODS: Period[] = ['month', 'quarter'];
export const periodLabel = (p: Period) => t(`periodo.${p}`);

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'] as const;
/** Etiqueta de un periodo a partir de su clave, la que da el servidor: "2025-03" (mes) o "2025-1" (trimestre). */
export function periodLabelOf(key: string, p: Period): string {
  const [year, n] = key.split('-');
  if (p === 'month') return t('stats.mesCorto', { mes: t(`stats.meses.${MESES[Number(n) - 1] ?? 'ene'}`), year: String(Number(year) % 100).padStart(2, '0') });
  return t('stats.trimestre', { year: Number(year), q: Number(n) });
}

// --- Cómo salen tus partidas del libro --------------------------------------------------------

export type ExitCase = 'end' | 'gap' | 'mine';
/** Orden de las filas del bloque, el mismo de las minigráficas. */
export const EXIT_CASES: ExitCase[] = ['end', 'gap', 'mine'];
export interface ExitLine { key: ExitCase; games: number; win: number; draw: number; loss: number; pct: number; points: number | undefined }

/** Puntos en %: ganada 1, tablas ½ (sobre las partidas con resultado). Es la misma cuenta que score(). */
export const pointsPct = score;

/**
 * Reparte 100 entre las partes con el método del resto mayor: cada % es entero y suman exactamente 100
 * (si hay partidas). Sin partidas, todo 0.
 */
export function percentsSumming100(counts: number[]): number[] {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total <= 0) return counts.map(() => 0);
  const exact = counts.map((c) => (c / total) * 100);
  const out = exact.map(Math.floor);
  let rest = 100 - out.reduce((a, b) => a + b, 0);
  const order = exact.map((e, i) => ({ i, frac: e - Math.floor(e) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) { if (rest <= 0) break; out[i]++; rest--; }
  return out;
}

/** Las tres filas del bloque (siempre, en orden), con su % de partidas (suman 100) y sus puntos. Lo que no llega o no es de ningún caso (null) no cuenta. */
export function exitLines(rows: { key: string; games: number; win: number; draw: number; loss: number }[]): ExitLine[] {
  const by = (k: ExitCase) => rows.find((r) => r.key === k) ?? { key: k, games: 0, win: 0, draw: 0, loss: 0 };
  const sel = EXIT_CASES.map(by);
  const pcts = percentsSumming100(sel.map((r) => r.games));
  return sel.map((r, i) => ({ key: r.key as ExitCase, games: r.games, win: r.win, draw: r.draw, loss: r.loss, pct: pcts[i], points: score(r) }));
}

// --- Para estudiar: las fugas que más puntos cuestan ----------------------------------------------

/** Mínimo de partidas para que una salida cuente como fuga: así no salen casos sueltos. */
export const LEAK_MIN_GAMES = 3;
/** Puntos perdidos: partidas menos puntos obtenidos (victoria 1, tablas medio punto). */
export const pointsLost = (x: { win: number; draw: number; loss: number }) => x.loss + x.draw / 2;

/**
 * Deja solo las fugas de verdad y las ordena por puntos perdidos. Cuenta 'mine' (te sales tú) y 'gap' (se sale
 * el rival y falta en tu libro), con al menos 3 partidas y que cuesten puntos; 'end', 'inside' y null no son fuga.
 * El servidor ya lo hace; aquí se repite para que lo que se enseña cumpla la regla venga lo que venga.
 */
export function topLeaks(rows: LeakRow[], limit = 3): (LeakRow & { lost: number })[] {
  return rows
    .filter((r) => (r.kind === 'mine' || r.kind === 'gap') && r.games >= LEAK_MIN_GAMES)
    .map((r) => ({ ...r, lost: pointsLost(r) }))
    .filter((r) => r.lost > 0)
    .sort((a, b) => b.lost - a.lost || b.games - a.games)
    .slice(0, limit);
}
