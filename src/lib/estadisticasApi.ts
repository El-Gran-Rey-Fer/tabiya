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

/** Una posición donde pierdes puntos: donde te sales tú (mine) o una jugada del rival que no tienes (gap). */
export interface Leak { rep: string | null; rep_name: string; color: Color; epd: string; ply: number; played: string; games: number; win: number; draw: number; loss: number }
export interface Leaks { mine: Leak[]; gap: Leak[] }
const leak = (r: Record<string, unknown>): Leak => ({
  rep: typeof r.rep === 'string' ? r.rep : null, rep_name: str(r.rep_name), color: r.color === 'black' ? 'black' : 'white',
  epd: str(r.epd), ply: int(r.ply), played: str(r.played), games: int(r.games), win: int(r.win), draw: int(r.draw), loss: int(r.loss),
});
export const normLeaks = (v: unknown): Leaks => {
  const d = obj(v);
  return { mine: list(d.mine).map(leak), gap: list(d.gap).map(leak) };
};
export const gamesLeaks = (color?: Color, rep?: string) => rpc('games_leaks', { p_color: color ?? null, p_rep: rep ?? null }, normLeaks);

/** Partidas por cómo acaba el libro: llegas al final, se sale el rival o te sales tú. */
export interface ExitCounts { games: number; end: number; gap: number; mine: number }
/** Lo que hace falta para la diferencia en Elo: partidas con resultado y los dos Elos, sus puntos y los esperados. */
export interface EloSums { n_elo: number; pts: number; exp: number }
export interface SummaryTotal extends ExitCounts { mine_n: number; mine_pts: number; other_n: number; other_pts: number }
export interface SummaryRep extends ExitCounts, EloSums { id: string; name: string; color: Color; key_epd: string }
/** Una rama de un repertorio; epd null es el resto. */
export interface SummaryBranch extends ExitCounts, EloSums { epd: string | null; name: string | null }
export interface Summary { recent: boolean; total: SummaryTotal; reps: SummaryRep[]; branches: SummaryBranch[] }
const exits = (r: Record<string, unknown>): ExitCounts => ({ games: int(r.games), end: int(r.end), gap: int(r.gap), mine: int(r.mine) });
const sums = (r: Record<string, unknown>): EloSums => ({ n_elo: int(r.n_elo), pts: int(r.pts), exp: int(r.exp) });
export const normSummary = (v: unknown): Summary => {
  const d = obj(v);
  const total = obj(d.total);
  return {
    recent: d.recent === true,
    total: { ...exits(total), mine_n: int(total.mine_n), mine_pts: int(total.mine_pts), other_n: int(total.other_n), other_pts: int(total.other_pts) },
    reps: list(d.reps).map((r) => ({ ...exits(r), ...sums(r), id: str(r.id), name: str(r.name), color: r.color === 'black' ? 'black' : 'white', key_epd: str(r.key_epd) })),
    branches: list(d.branches).map((r) => ({ ...exits(r), ...sums(r), epd: typeof r.epd === 'string' ? r.epd : null, name: typeof r.name === 'string' ? r.name : null })),
  };
};
export const gamesSummary = (color?: Color, rep?: string) => rpc('games_rep_summary', { p_color: color ?? null, p_rep: rep ?? null }, normSummary);

/** Partidas con Elo a partir de las que se enseña la diferencia: con menos, baila demasiado. */
export const MIN_PARTIDAS_ELO = 30;
export interface EloDiff { value: number; tone: 'good' | 'bad' | 'flat' }
/**
 * Cuánto Elo rindes de más o de menos respecto a lo esperado, a la decena. null: pocas partidas. Solo lleva
 * color si supera el margen de la suerte (327 / raíz de n).
 */
export function eloDiff({ n_elo: n, pts, exp }: EloSums): EloDiff | null {
  if (n < MIN_PARTIDAS_ELO) return null;
  // Con todo ganado o todo perdido la cuenta se va a infinito: se deja a media partida del extremo.
  const clamp = (p: number) => Math.min(1 - 0.5 / n, Math.max(0.5 / n, p));
  const elo = (p: number) => 400 * Math.log10(p / (1 - p));
  const raw = elo(clamp(pts / n)) - elo(exp / n);
  const value = Math.round(raw / 10) * 10 || 0;
  return { value, tone: value !== 0 && Math.abs(raw) > 327 / Math.sqrt(n) ? (raw > 0 ? 'good' : 'bad') : 'flat' };
}
/** "−40", "+20", "0": con el signo menos de verdad. */
export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `\u2212${-n}` : '0');

/** Peor diferencia primero; las de pocas partidas al final, la de más partidas antes. */
export function byElo<T extends EloSums & { games: number; name: string | null }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const x = eloDiff(a);
    const y = eloDiff(b);
    if (x && y) return x.value - y.value || b.games - a.games;
    if (x || y) return x ? -1 : 1;
    return b.games - a.games || (a.name ?? '').localeCompare(b.name ?? '');
  });
}

/** Partidas a cada lado a partir de las que se comparan los puntos. */
export const MIN_PARTIDAS_FRASE = 20;
export type Frase = { kind: 'compare'; mine: number; other: number } | { kind: 'often'; of10: number };
/** La frase de la tarjeta: comparar puntos solo si hay partidas suficientes y salirte tú se nota (10 o más). */
export function fraseSalidas(t: SummaryTotal): Frase {
  if (t.mine_n >= MIN_PARTIDAS_FRASE && t.other_n >= MIN_PARTIDAS_FRASE) {
    const mine = Math.round((100 * t.mine_pts) / t.mine_n);
    const other = Math.round((100 * t.other_pts) / t.other_n);
    if (other - mine >= 10) return { kind: 'compare', mine, other };
  }
  return { kind: 'often', of10: t.games ? Math.round((10 * t.mine) / t.games) : 0 };
}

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
