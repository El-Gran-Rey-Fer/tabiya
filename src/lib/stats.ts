import { t } from '../i18n';
// Estadísticas. El cálculo vive en el servidor (stats_summary, stats_progress y study_summary), y es
// el mismo para todos tus repertorios y para cada uno: el repertorio es un filtro más. Aquí queda lo
// que se hace con lo que llega: puntuación, nombres de las aperturas y etiquetas de los periodos.

import { openingName } from './openings';
import { pathTo, type Tree } from './tree';
import { branchChainFor, type Repertoire } from './repertoire';
import { TOP, type StatsOpeningRow } from './gamesStore';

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

/** Nombre de rama del usuario (cadena "Italiana > Fegatello") de una posición del árbol, si alguna rama del camino lo tiene. */
export function branchNameOf(rep: Repertoire, tree: Tree, epd: string): string | undefined {
  const id = tree.canonical.get(epd);
  if (id === undefined) return undefined;
  const chain = branchChainFor(rep, [tree.root.epd, ...pathTo(tree, id).map((n) => n.epd)]);
  return chain.length ? chain.join(' > ') : undefined;
}

/**
 * Nombre de la apertura de una partida: el de la rama del usuario (si pasa su repertorio y la rama lo tiene)
 * y, de respaldo, el último nombre de Lichess conocido por el camino del repertorio hasta donde se salió
 * (sin leer el PGN, que no se descarga).
 */
export function openingOf(tree: Tree, epd: string, rep?: Repertoire): string {
  const own = rep ? branchNameOf(rep, tree, epd) : undefined;
  if (own) return own;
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
  repOf?: (repertoireId: string) => Repertoire | undefined,
): OpeningResult[] {
  const by = new Map<string, OpeningResult>();
  for (const r of rows) {
    const tree = treeOf(r.repertoire_id);
    const name = tree ? openingOf(tree, r.epd, repOf?.(r.repertoire_id)) : t('stats.sinNombre');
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

type Mes = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
export type Period = 'month' | 'quarter';
export const PERIODS: Period[] = ['month', 'quarter'];
export const periodLabel = (p: Period) => t(`periodo.${p}`);

/** Etiqueta de un periodo a partir de su clave, la que da el servidor: "2025-03" (mes) o "2025-1" (trimestre). Las claves de temporada y año (apps antiguas) se enseñan tal cual. */
export function periodLabelOf(key: string, p: Period): string {
  const [year, n] = key.split('-');
  if (p === 'month') return t('stats.mesCorto', { month: t(`stats.mes.${Number(n) as Mes}`), yy: String(Number(year) % 100).padStart(2, '0') });
  return t('stats.trimestre', { year: Number(year), q: Number(n) });
}

// --- Tarjetas y cabecera ------------------------------------------------------

/** Lo que devuelve stats_cards: números de una tarjeta (o de la cabecera). */
export interface StatsCard {
  games: number; win: number; draw: number; loss: number;
  with_book: number; mine: number; end: number;
  /** Jugadas tuyas que estaban en el libro y acertaste */
  own_ok: number;
  /** Partidas con resultado y los dos Elo, con sus puntos reales y esperados */
  elo_games: number; elo_pts: number; elo_exp: number;
}

/** Puntos esperados de una partida según el Elo: 1 / (1 + 10^((Elo rival - tu Elo) / 400)). */
export const expectedScore = (userElo: number, opponentElo: number) => 1 / (1 + 10 ** ((opponentElo - userElo) / 400));
/** Precisión en libro: % de tus jugadas del libro que acertaste (las que te saltaste cuentan como fallo). */
export const bookAccuracy = (c: Pick<StatsCard, 'own_ok' | 'mine'>) => pctOf(c.own_ok, c.own_ok + c.mine);
/** Puntos reales menos esperados (sobre las partidas con los dos Elo), a un decimal; undefined sin partidas con Elo. */
export const overPerformance = (c: Pick<StatsCard, 'elo_games' | 'elo_pts' | 'elo_exp'>) =>
  c.elo_games > 0 ? Math.round((c.elo_pts - c.elo_exp) * 10) / 10 : undefined;
/** % de partidas con libro que llegan al final de tu preparación. */
export const reachEnd = (c: Pick<StatsCard, 'end' | 'with_book'>) => pctOf(c.end, c.with_book);
/**
 * Puntos del polyline de la minigráfica de una tarjeta: % de puntos por mes (escala vertical 0 a 100 %, en un
 * viewBox de 100 x 28) sobre los últimos 6 meses con partidas, con la x repartida de 0 a 100. Null si no hay
 * dos puntos (no se dibuja línea; el hueco se reserva igual).
 */
export function miniLinea(serie: readonly { win: number; draw: number; loss: number }[] | null | undefined): string | null {
  const pts = (serie ?? []).filter((r) => score(r) !== undefined).slice(-6);
  if (pts.length < 2) return null;
  return pts.map((r, i) => {
    const x = (i * 100) / (pts.length - 1);
    const y = 28 - ((score(r) ?? 0) / 100) * 28;
    return `${Number(x.toFixed(2))},${Number(y.toFixed(2))}`;
  }).join(' ');
}
