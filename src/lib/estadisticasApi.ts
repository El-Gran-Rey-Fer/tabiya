// Estadísticas v3: las funciones del servidor (migraciones 20261242 a 20261244). El cálculo se hace allí y a la
// app solo llegan números finales; aquí solo se piden y se dejan en una forma segura (nunca un 0 inventado:
// lo que no hay es null).
import { t } from '../i18n';
import { supabase } from './supabase';
import { cached } from './store';
import type { Color } from './repertoire';
import { percentsSumming100 } from './stats';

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

/** La tarjeta de Estudio de un solo color. */
export const studyHead = (color: Color) => rpc('study_head', { p_color: color }, (v) => counts(obj(v)));

/** La posición clave de cada repertorio (id -> EPD), la del tablero de su ficha. */
export const repKeys = () => rpc('rep_key_positions', undefined, (v) => Object.fromEntries(list(v).map((r) => [str(r.rep_id), str(r.key_epd)])));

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
export type SummaryTotal = ExitCounts;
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
    total: exits(total),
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

/** La frase de la tarjeta: el trozo más grande de la barra, de cada 10 partidas. Empate: rival, tú, final. */
export type Frase = { kind: 'gap' | 'mine' | 'end'; of10: number };
export function fraseSalidas(c: ExitCounts): Frase {
  const [end, gap, mine] = percentsSumming100([c.end, c.gap, c.mine]);
  const top = Math.max(gap, mine, end);
  const kind = gap === top ? 'gap' : mine === top ? 'mine' : 'end';
  return { kind, of10: Math.round(top / 10) };
}

/** ¿Lo guardado de las salidas del libro está al día? Si no, hay que pedir refreshGameExits() antes de fiarse de los números. */
export async function exitsStale(): Promise<boolean> {
  if (navigator.onLine === false) throw new Error('Failed to fetch');
  const { data, error } = await db().rpc('exits_stale');
  if (error) throw error;
  return data === true;
}

// --- Evolución por mes -------------------------------------------------------

/** Con menos partidas que estas en un mes, ese mes no tiene punto. */
export const MIN_PARTIDAS_MES = 5;
/** keys: los 6 últimos meses ("2027-01"). rows: rep null es el total. */
export interface Months<T> { keys: string[]; rows: (T & { rep: string | null; key: string })[] }
const months = <T,>(v: unknown, row: (r: Record<string, unknown>) => T): Months<T> => {
  const d = obj(v);
  return {
    keys: Array.isArray(d.keys) ? d.keys.map(str) : [],
    rows: list(d.rows).map((r) => ({ ...row(r), rep: typeof r.rep === 'string' ? r.rep : null, key: str(r.key) })),
  };
};
export const normGamesMonths = (v: unknown) => months(v, (r) => ({ games: int(r.games), ok: int(r.ok) }));
export const normStudyMonths = (v: unknown) => months(v, (r) => ({ learned: int(r.learned) }));
export const gamesMonths = (color?: Color) => rpc('games_months', { p_color: color ?? null }, normGamesMonths);
export const studyMonths = (color?: Color) => rpc('study_months', { p_color: color ?? null }, normStudyMonths);

/** % de partidas sin salirte tú, mes a mes (null: pocas partidas ese mes). */
export function sinSalirte(m: ReturnType<typeof normGamesMonths>, rep: string | null): (number | null)[] {
  return m.keys.map((key) => {
    const r = m.rows.find((x) => x.rep === rep && x.key === key);
    return r && r.games >= MIN_PARTIDAS_MES ? Math.round((100 * r.ok) / r.games) : null;
  });
}
/** Jugadas aprendidas al final de cada mes (sin fila, ninguna). */
export function aprendidasPorMes(m: ReturnType<typeof normStudyMonths>, rep: string | null): number[] {
  return m.keys.map((key) => m.rows.find((x) => x.rep === rep && x.key === key)?.learned ?? 0);
}

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
/** "2026-12" es Dic. */
export const monthLabel = (key: string): string => MESES[Number(key.split('-')[1]) - 1] ?? key;
