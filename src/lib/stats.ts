import { t } from '../i18n';
// Estadísticas. El cálculo vive en el servidor (stats_summary, stats_progress y study_summary), y es
// el mismo para todos tus repertorios y para cada uno: el repertorio es un filtro más. Aquí queda lo
// que se hace con lo que llega: puntuación, nombres de las aperturas y etiquetas de los periodos.

import { openingName } from './openings';
import { pathTo, type Tree } from './tree';
import type { StatsOpeningRow } from './gamesStore';

/** Puntuación en %: victoria 1, tablas ½ (sobre las partidas con resultado). */
export const score = (x: { win: number; draw: number; loss: number }) => {
  const n = x.win + x.draw + x.loss;
  return n ? Math.round(((x.win + x.draw / 2) / n) * 100) : undefined;
};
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
  const list = [...by.values()].sort((a, b) => b.games - a.games);
  // Las salidas de libro que no caben en la lista del servidor, juntas al final: así los totales cuadran.
  if (other && other.games > 0) list.push({ name: t('stats.otras'), games: other.games, win: other.win, draw: other.draw, loss: other.loss, eloSum: other.elo_sum, eloN: other.elo_n });
  return list;
}

// --- Evolución en el tiempo --------------------------------------------------

export type Period = 'quarter' | 'season' | 'year';
export const PERIODS: Period[] = ['quarter', 'season', 'year'];
export const periodLabel = (p: Period) => t(`periodo.${p}`);

/** Etiqueta de un periodo a partir de su clave, la que da el servidor: "2025-1" (trimestre), "2024" (temporada de julio a junio, 2024-25) o "2025" (año). */
export function periodLabelOf(key: string, p: Period): string {
  if (p === 'quarter') { const [year, q] = key.split('-'); return t('stats.trimestre', { year: Number(year), q: Number(q) }); }
  if (p === 'season') { const start = Number(key); return `${start}-${String((start + 1) % 100).padStart(2, '0')}`; }
  return key;
}
