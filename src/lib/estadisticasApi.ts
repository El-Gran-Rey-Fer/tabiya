// Estadísticas v3: las funciones del servidor (migraciones 20261242 a 20261244). El cálculo se hace allí y a la
// app solo llegan números finales; aquí solo se piden y se dejan en una forma segura (nunca un 0 inventado:
// lo que no hay es null).
import { t } from '../i18n';
import { supabase } from './supabase';
import { cached } from './store';
import type { Color } from './repertoire';

function db() {
  if (!supabase) throw new Error(t('errores.sinSupabase'));
  return supabase;
}

async function rpc<T>(name: string, params: Record<string, unknown> | undefined, norm: (v: unknown) => T): Promise<T> {
  return cached(`est3:${name}:${JSON.stringify(params ?? {})}`, async () => {
    if (navigator.onLine === false) throw new Error('Failed to fetch');
    const { data, error } = await db().rpc(name, params);
    if (error) throw error;
    return norm(data);
  }, (v) => v, (v) => v);
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const int = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export type Period = 'month' | 'quarter';

// --- Estudio ---------------------------------------------------------------

export interface StudyCounts { total: number; learned: number; learning: number; new: number; due: number; ret_n: number; ret_pct: number | null }
export interface StudyRep extends StudyCounts { id: string; name: string; color: Color }
export interface StudyOverview { global: StudyCounts; reps: StudyRep[] }

const counts = (r: Record<string, unknown>): StudyCounts => ({
  total: int(r.total), learned: int(r.learned), learning: int(r.learning), new: int(r.new), due: int(r.due),
  ret_n: int(r.ret_n), ret_pct: num(r.ret_pct),
});
export const normStudyOverview = (v: unknown): StudyOverview => {
  const d = obj(v);
  return {
    global: counts(obj(d.global)),
    reps: list(d.reps).map((r) => ({ ...counts(r), id: str(r.id), name: str(r.name), color: r.color === 'black' ? 'black' : 'white' })),
  };
};
export const studyOverview = () => rpc('study_overview', undefined, normStudyOverview);

/** Un punto de una evolución. rep null = global. Un % null es "sin datos" en ese periodo. */
export interface EvoRow { rep: string | null; key: string; games: number; a: number | null; b: number | null }
export const normStudyEvolution = (v: unknown): EvoRow[] =>
  list(v).map((r) => ({ rep: typeof r.rep === 'string' ? r.rep : null, key: str(r.key), games: int(r.ret_n), a: num(r.dom_pct), b: num(r.ret_pct) }));
export const studyEvolution = (period: Period) => rpc('study_evolution', { p_period: period }, normStudyEvolution);

export interface BranchRow { rep: string; rep_name: string; epd: string | null; name: string | null; total: number; learned: number; learning: number; new: number }
export const normStudyBranches = (v: unknown): BranchRow[] =>
  list(v).map((r) => ({ rep: str(r.rep), rep_name: str(r.rep_name), epd: typeof r.epd === 'string' ? r.epd : null, name: typeof r.name === 'string' ? r.name : null,
    total: int(r.total), learned: int(r.learned), learning: int(r.learning), new: int(r.new) }));
export const studyBranches = (color: Color) => rpc('study_branches', { p_color: color }, normStudyBranches);

// --- Partidas --------------------------------------------------------------

export interface GamesCounts { games: number; ac_pct: number | null; cob_pct: number | null; lle: number | null }
export interface GamesRep extends GamesCounts { id: string; name: string; color: Color; dep: number | null }
export interface GamesOverview { total_games: number; global: GamesCounts; reps: GamesRep[] }
const gcounts = (r: Record<string, unknown>): GamesCounts => ({ games: int(r.games), ac_pct: num(r.ac_pct), cob_pct: num(r.cob_pct), lle: num(r.lle) });
export const normGamesOverview = (v: unknown): GamesOverview => {
  const d = obj(v);
  return {
    total_games: int(d.total_games), global: gcounts(obj(d.global)),
    reps: list(d.reps).map((r) => ({ ...gcounts(r), id: str(r.id), name: str(r.name), color: r.color === 'black' ? 'black' : 'white', dep: num(r.dep) })),
  };
};
export const gamesOverview = () => rpc('games_overview', undefined, normGamesOverview);

export const normGamesEvolution = (v: unknown): EvoRow[] =>
  list(v).map((r) => ({ rep: typeof r.rep === 'string' ? r.rep : null, key: str(r.key), games: int(r.games), a: num(r.ac_pct), b: num(r.cob_pct) }));
export const gamesEvolution = (period: Period) => rpc('games_evolution', { p_period: period }, normGamesEvolution);

export interface GameBranchRow { rep: string; rep_name: string; epd: string | null; name: string | null; games: number; ac_pct: number | null }
export const normGamesBranches = (v: unknown): GameBranchRow[] =>
  list(v).map((r) => ({ rep: str(r.rep), rep_name: str(r.rep_name), epd: typeof r.epd === 'string' ? r.epd : null, name: typeof r.name === 'string' ? r.name : null,
    games: int(r.games), ac_pct: num(r.ac_pct) }));
export const gamesByBranch = (color: Color) => rpc('games_by_branch', { p_color: color }, normGamesBranches);

export interface StudySpot { kind: 'mine' | 'gap'; rep: string; rep_name: string; epd: string; ply: number; played: string; games: number; win: number; draw: number; loss: number }
export interface StudyFail { rep: string; rep_name: string; epd: string; san: string; failures: number; attempts: number }
export interface ToStudy { games: StudySpot[]; study: StudyFail[] }
export const normToStudy = (v: unknown): ToStudy => {
  const d = obj(v);
  return {
    games: list(d.games).map((r) => ({ kind: r.kind === 'gap' ? 'gap' : 'mine', rep: str(r.rep), rep_name: str(r.rep_name), epd: str(r.epd), ply: int(r.ply), played: str(r.played),
      games: int(r.games), win: int(r.win), draw: int(r.draw), loss: int(r.loss) })),
    study: list(d.study).map((r) => ({ rep: str(r.rep), rep_name: str(r.rep_name), epd: str(r.epd), san: str(r.san), failures: int(r.failures), attempts: int(r.attempts) })),
  };
};
export const gamesToStudy = (color: Color, rep?: string) => rpc('games_to_study', { p_color: color, p_rep: rep ?? null }, normToStudy);

export interface GapRow { rep: string; rep_name: string; epd: string; ply: number; played: string; games: number }
export const normGaps = (v: unknown): GapRow[] =>
  list(v).map((r) => ({ rep: str(r.rep), rep_name: str(r.rep_name), epd: str(r.epd), ply: int(r.ply), played: str(r.played), games: int(r.games) }));
export const gamesGaps = (color: Color, rep?: string) => rpc('games_gaps', { p_color: color, p_rep: rep ?? null }, normGaps);

export interface Heat { total: number; nodes: Map<string, number> }
export const normHeat = (v: unknown): Heat => {
  const d = obj(v);
  return { total: int(d.total), nodes: new Map(list(d.nodes).map((r) => [str(r.epd), int(r.n)] as [string, number])) };
};
export const gamesHeat = async (rep: string) => {
  // Un Map no se guarda tal cual en la copia local: se guarda la lista y se rehace.
  const raw = await rpc('games_heat', { p_rep: rep }, (v) => {
    const h = normHeat(v);
    return { total: h.total, nodes: [...h.nodes].map(([epd, n]) => ({ epd, n })) };
  });
  return { total: raw.total, nodes: new Map(raw.nodes.map((x) => [x.epd, x.n] as [string, number])) };
};

/** ¿Lo guardado de las salidas del libro está al día? Si no, hay que pedir refreshGameExits() antes de fiarse de los números. */
export async function exitsStale(): Promise<boolean> {
  if (navigator.onLine === false) throw new Error('Failed to fetch');
  const { data, error } = await db().rpc('exits_stale');
  if (error) throw error;
  return data === true;
}

// --- Reglas de lo que se enseña (en un sitio, con su prueba) -----------------

/** Con menos partidas que estas, las gráficas de partidas dicen "faltan datos". */
export const MIN_PARTIDAS_EVOLUCION = 30;
/** Con menos repasos que estos en el periodo mostrado, la gráfica de estudio dice "faltan datos". */
export const MIN_REPASOS_EVOLUCION = 20;
/** Con menos partidas que estas la pantalla de partidas enseña el aviso de "pocas partidas". */
export const MIN_PARTIDAS_PANTALLA = 30;

/** Trimestre o mes de una clave del servidor, para el eje: "2026-12" es Dic, "2026-4" es T4. */
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
export function periodLabel(key: string, period: Period): string {
  if (period === 'quarter') return `T${key.split('-')[1] ?? ''}`;
  return MESES[Number(key.split('-')[1]) - 1] ?? key;
}

/** Los dos valores de la serie de un repertorio (o global con rep null), por periodo y en orden. */
export function seriesOf(rows: EvoRow[], rep: string | null): { keys: string[]; a: (number | null)[]; b: (number | null)[]; games: number[] } {
  const mine = rows.filter((r) => r.rep === rep).sort((x, y) => x.key.localeCompare(y.key));
  return { keys: mine.map((r) => r.key), a: mine.map((r) => r.a), b: mine.map((r) => r.b), games: mine.map((r) => r.games) };
}

/** Quita los periodos vacíos del principio (aún no había nada): la gráfica empieza donde hay datos. */
export function trimLeading<T extends { a: number | null }>(points: T[]): T[] {
  const first = points.findIndex((p) => p.a !== null);
  return first < 0 ? [] : points.slice(first);
}

/** Puntos con valor de una serie (sin los huecos). */
export const filled = (v: (number | null)[]): number[] => v.filter((x): x is number => x !== null);

/** Cambio entre el primer y el último valor con dato (null si no hay dos). */
export function delta(v: (number | null)[]): number | null {
  const f = filled(v);
  return f.length < 2 ? null : f[f.length - 1] - f[0];
}
