import { t } from '../i18n';
// Partidas en Supabase: cuentas, importación, desviaciones y fallos al repaso.

import { supabase } from './supabase';
import { bestRepertoire, fingerprint, parseGames, userColor, type GameDeviation, type ParsedGame, type Speed } from './games';
import type { Color, Repertoire } from './repertoire';
import { cardKey, grade, type CardRow } from './srs';
import { cached, loadCards, loadRepertoire, saveReview, type RepertoireSummary } from './store';

function db() {
  if (!supabase) throw new Error(t('errores.sinSupabase'));
  return supabase;
}

// --- Cuentas y nombres ------------------------------------------------------

export interface Account { kind: 'lichess' | 'name'; value: string; synced_at: string | null }

export async function listAccounts(): Promise<Account[]> {
  return cached('accounts', fetchAccounts, (v) => v, (v) => v);
}
async function fetchAccounts(): Promise<Account[]> {
  const { data, error } = await db().from('player_accounts').select('kind, value, synced_at').order('created_at');
  if (error) throw error;
  return (data ?? []) as Account[];
}

export async function addAccount(kind: Account['kind'], value: string) {
  const { error } = await db().from('player_accounts').upsert({ kind, value: value.trim() }, { onConflict: 'user_id,kind,value', ignoreDuplicates: true });
  if (error) throw error;
}

export async function removeAccount(kind: Account['kind'], value: string) {
  const { error } = await db().from('player_accounts').delete().eq('kind', kind).eq('value', value);
  if (error) throw error;
}

// --- Lichess ----------------------------------------------------------------

/**
 * Descarga partidas de un usuario de Lichess (públicas, sin entrar con su
 * cuenta). since = solo las posteriores a esa fecha. Solo ajedrez estándar.
 */
/** Qué descargar de Lichess (se recuerda por cuenta y vale también para "Actualizar"). */
export interface LichessOptions {
  amount: 'all' | 'last' | 'since';
  last: number;
  /** AAAA-MM-DD */
  sinceDate: string;
  speeds: Speed[];
  /** Partidas por puntos (rated en Lichess) */
  rated: boolean;
  /** Partidas amistosas (sin Elo) */
  casual: boolean;
}
export const DEFAULT_LICHESS: LichessOptions = { amount: 'last', last: 500, sinceDate: '', speeds: ['blitz', 'rapid', 'classical'], rated: true, casual: true };
const PERF: Record<Speed, string> = { bullet: 'ultraBullet,bullet', blitz: 'blitz', rapid: 'rapid', classical: 'classical', correspondence: 'correspondence' };

export async function fetchLichessGames(username: string, opts: { since?: Date; max?: number; speeds?: Speed[]; rated?: boolean; casual?: boolean; onProgress?: (n: number) => void } = {}): Promise<string> {
  const speeds = opts.speeds?.length ? opts.speeds : (Object.keys(PERF) as Speed[]);
  const params = new URLSearchParams({ perfType: speeds.map((s) => PERF[s]).join(','), clocks: 'false', evals: 'false', opening: 'false' });
  if (opts.since) params.set('since', String(opts.since.getTime() + 1));
  if (opts.max) params.set('max', String(opts.max));
  // Las dos o ninguna marcada: sin filtro. Solo una: rated=true o rated=false.
  if (opts.rated !== opts.casual) params.set('rated', opts.rated ? 'true' : 'false');
  let res: Response;
  try {
    res = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(username.trim())}?${params}`, { headers: { Accept: 'application/x-chess-pgn' } });
  } catch {
    throw new Error(t('errores.lichessConexion'));
  }
  if (res.status === 404) throw new Error(t('errores.lichessUsuario', { username }));
  if (res.status === 429) throw new Error(t('errores.lichessEspera'));
  if (!res.ok || !res.body) throw new Error(t('errores.lichessError', { status: res.status }));
  // Se lee poco a poco: con muchas partidas la respuesta es larga.
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    text += dec.decode(value, { stream: true });
    opts.onProgress?.((text.match(/^\[Event /gm) ?? []).length);
  }
  return text;
}

// --- Importar ---------------------------------------------------------------

export interface ImportResult { added: number; duplicates: number; notMine: number; withRepertoire: number; toReview: number }

interface LoadedRep { id: string; name: string; rep: Repertoire }

export async function loadAllRepertoires(list: RepertoireSummary[]): Promise<LoadedRep[]> {
  const out: LoadedRep[] = [];
  for (const r of list) {
    const { repertoire } = await loadRepertoire(r.id);
    out.push({ id: r.id, name: r.name, rep: repertoire });
  }
  return out;
}

/** Id fijo (formato uuid) derivado de un texto: reimportar no repite el repaso. */
async function stableUuid(text: string) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).slice(0, 16);
  h[6] = (h[6] & 0x0f) | 0x40;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

const gameTime = (g: ParsedGame) => (g.playedAt ? new Date(g.playedAt) : g.date ? new Date(`${g.date}T12:00:00Z`) : undefined);

/**
 * Guarda las partidas tuyas (según tus cuentas y nombres), con el repertorio
 * que mejor encaja y dónde se salieron del libro. Las repetidas se ignoran.
 * Con toReview, cada vez que te saliste tú del libro esa posición cuenta como
 * fallo y vuelve antes al repaso (si la partida es posterior a tu último repaso).
 */
export async function importGames(parsed: ParsedGame[], identities: string[], reps: LoadedRep[], opts: { source: 'pgn' | 'lichess'; toReview: boolean }): Promise<ImportResult> {
  const result: ImportResult = { added: 0, duplicates: 0, notMine: 0, withRepertoire: 0, toReview: 0 };
  const mine: { g: ParsedGame; color: Color; account: string; sourceId: string }[] = [];
  for (const g of parsed) {
    const color = userColor(g, identities);
    if (!color) { result.notMine++; continue; }
    const sourceId = opts.source === 'lichess' && g.lichessId ? g.lichessId : await fingerprint(g);
    mine.push({ g, color, account: color === 'white' ? g.white : g.black, sourceId });
  }

  let cards: Map<string, CardRow> | undefined;
  const latestMine = new Map<string, { repId: string; epd: string; at: Date; gameId: string; played: string | null }>();
  for (let i = 0; i < mine.length; i += 200) {
    const chunk = mine.slice(i, i + 200);
    const rows = chunk.map(({ g, color, account, sourceId }) => ({
      pgn: g.pgn, played_at: g.date ?? null, played_ts: g.playedAt ?? null, time_control: g.timeControl ?? null,
      speed: g.speed ?? null, user_color: color, account,
      opponent: color === 'white' ? g.black : g.white,
      opponent_elo: (color === 'white' ? g.blackElo : g.whiteElo) ?? null,
      result: g.result ?? null, source: opts.source, source_id: sourceId,
    }));
    const { data, error } = await db().from('games')
      .upsert(rows, { onConflict: 'user_id,source,source_id', ignoreDuplicates: true })
      .select('id, source_id');
    if (error) throw error;
    const inserted = new Map((data ?? []).map((r) => [r.source_id as string, r.id as string]));
    result.added += inserted.size;
    result.duplicates += chunk.length - inserted.size;

    const devRows: Record<string, unknown>[] = [];
    for (const m of chunk) {
      const id = inserted.get(m.sourceId);
      if (!id) continue;
      const best = bestRepertoire(reps, m.color, m.g.pgn);
      if (!best) continue;
      result.withRepertoire++;
      devRows.push(devRow(id, best.item.id, best.dev));
      const at = gameTime(m.g);
      if (opts.toReview && best.dev.kind === 'mine' && at) {
        // Por posición, solo la desviación más reciente (se aplica al final).
        const k = `${best.item.id} ${best.dev.epd}`;
        const prev = latestMine.get(k);
        if (!prev || prev.at < at) latestMine.set(k, { repId: best.item.id, epd: best.dev.epd, at, gameId: id, played: best.dev.played ?? null });
      }
    }
    if (devRows.length) {
      const { error: e } = await db().from('game_deviations').upsert(devRows, { onConflict: 'game_id,repertoire_id' });
      if (e) throw e;
    }
  }
  // Que tus desviaciones vuelvan al repaso: una vez por posición, con la partida
  // más reciente, y solo si es posterior a tu último repaso de esa posición.
  // Cuenta como fallo de cada jugada tuya del libro en esa posición (no jugaste ninguna).
  for (const d of latestMine.values()) {
    cards ??= await loadCards();
    const rep = reps.find((r) => r.id === d.repId)?.rep;
    const book = (rep?.moves.get(d.epd) ?? []).filter((m) => m.ours);
    let any = false;
    for (const m of book) {
      const k = cardKey(d.epd, m.to);
      const prev = cards.get(k);
      const last = prev?.fsrs?.last_review ? new Date(prev.fsrs.last_review) : undefined;
      if (last && last >= d.at) continue;
      const row = grade(prev, d.epd, false, d.at, m.to);
      // Que vuelva ya al repaso, aunque la partida sea antigua.
      const due = new Date(Math.min(new Date(row.due!).getTime(), Date.now()));
      const card = { ...row, due: due.toISOString(), fsrs: row.fsrs ? { ...row.fsrs, due } : null };
      cards.set(k, card);
      await saveReview(d.repId, card, {
        correct: false, source: 'game', responseMs: 0, at: d.at, played: d.played ?? undefined,
        id: await stableUuid(`${d.gameId}:${d.repId}:${m.to}`),
      });
      any = true;
    }
    if (any) result.toReview++;
  }
  return result;
}

const devRow = (gameId: string, repId: string, d: GameDeviation) => ({
  game_id: gameId, repertoire_id: repId, kind: d.kind, ply: d.ply, epd: d.epd,
  expected: d.expected, played: d.played, book_plies: d.bookPlies,
});

/** Vuelve a calcular a qué repertorio pertenece cada partida (tras cambiar tus repertorios). */
export async function recomputeDeviations(reps: LoadedRep[], onProgress?: (done: number, total: number) => void) {
  const games = await fetchGamePgns();
  const { error } = await db().from('game_deviations').delete().not('game_id', 'is', null);
  if (error) throw error;
  const rows: Record<string, unknown>[] = [];
  games.forEach((g, i) => {
    const best = g.user_color ? bestRepertoire(reps, g.user_color, g.pgn) : undefined;
    if (best) rows.push(devRow(g.id, best.item.id, best.dev));
    if (i % 50 === 0) onProgress?.(i, games.length);
  });
  for (let i = 0; i < rows.length; i += 500) {
    const { error: e } = await db().from('game_deviations').insert(rows.slice(i, i + 500));
    if (e) throw e;
  }
}

/** Solo para recalcular: el PGN de cada partida, por páginas. */
async function fetchGamePgns(): Promise<{ id: string; pgn: string; user_color: Color | null }[]> {
  const { data: u } = await db().auth.getSession();
  const uid = u.session?.user.id;
  const out: { id: string; pgn: string; user_color: Color | null }[] = [];
  for (let from = 0; ; from += 1000) {
    let q = db().from('games').select('id, pgn, user_color').order('id').range(from, from + 999);
    if (uid) q = q.eq('user_id', uid);
    const { data, error } = await q;
    if (error) throw error;
    out.push(...((data ?? []) as { id: string; pgn: string; user_color: Color | null }[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

// --- Leer -------------------------------------------------------------------

export interface StoredGame {
  id: string;
  played_at: string | null;
  played_ts: string | null;
  speed: Speed | null;
  user_color: Color | null;
  account: string | null;
  opponent: string | null;
  opponent_elo: number | null;
  result: string | null;
  source: 'pgn' | 'lichess';
  source_id: string | null;
  deviation: (GameDeviation & { repertoire_id: string }) | null;
}

/** Filtros de la lista de partidas (vacío = todos). rep: id, o '-' = sin repertorio. since: fecha ISO. */
export interface GameFilters { account?: string; speed?: string; year?: string; rep?: string; result?: string; kind?: string; since?: string }
export interface GamesSum { win: number; draw: number; loss: number; mine: number; gap: number; end: number; inside: number }
export interface GamesPage { total: number; sum: GamesSum; rows: StoredGame[] }

type PageRow = Omit<StoredGame, 'deviation'> & {
  repertoire_id: string | null; kind: GameDeviation['kind'] | null; ply: number | null; epd: string | null;
  expected: string[] | null; played: string | null; book_plies: number | null;
};
const toGame = (r: PageRow): StoredGame => ({
  id: r.id, played_at: r.played_at, played_ts: r.played_ts, speed: r.speed, user_color: r.user_color, account: r.account,
  opponent: r.opponent, opponent_elo: r.opponent_elo, result: r.result, source: r.source, source_id: r.source_id,
  deviation: r.repertoire_id && r.kind ? {
    repertoire_id: r.repertoire_id, kind: r.kind, ply: r.ply ?? 0, epd: r.epd ?? '',
    expected: r.expected ?? [], played: r.played ?? null, bookPlies: r.book_plies ?? 0,
  } : null,
});

/**
 * Una página de tus partidas, filtrada y con el resumen, calculada en el
 * servidor (sin descargar todas). Sin conexión, la última copia de esa misma página.
 */
export async function gamesPage(filters: GameFilters, offset = 0, limit = 100): Promise<GamesPage> {
  const clean = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
  return cached(`games:${JSON.stringify(clean)}:${offset}:${limit}`, async () => {
    if (navigator.onLine === false) throw new Error('Failed to fetch');
    const { data, error } = await db().rpc('games_page', { p_filters: clean, p_offset: offset, p_limit: limit });
    if (error) throw error;
    const d = data as { total: number; sum: GamesSum; rows: PageRow[] };
    return { total: d.total, sum: d.sum, rows: d.rows.map(toGame) };
  }, (v) => v, (v) => v);
}

/** Cuentas, ritmos y años con partidas, para los filtros. */
export async function gamesFacets(): Promise<{ accounts: string[]; speeds: Speed[]; years: string[] }> {
  return cached('games:facets', async () => {
    if (navigator.onLine === false) throw new Error('Failed to fetch');
    const { data, error } = await db().rpc('games_facets');
    if (error) throw error;
    return data as { accounts: string[]; speeds: Speed[]; years: string[] };
  }, (v) => v, (v) => v);
}

/** Tus partidas (no las de alumnos que te dejen verlas), más recientes primero. Sin conexión, la copia del dispositivo. */
/** Tus partidas, sin el PGN. `onProgress`: cuántas van descargadas (vienen de mil en mil). */
export async function listGames(onProgress?: (n: number) => void): Promise<StoredGame[]> {
  return cached('games', () => fetchGames(onProgress), (v) => v, (v) => v);
}
async function fetchGames(onProgress?: (n: number) => void): Promise<StoredGame[]> {
  const { data: u } = await db().auth.getSession();
  const uid = u.session?.user.id;
  const out: StoredGame[] = [];
  for (let from = 0; ; from += 1000) {
    let q = db().from('games')
      // Sin el PGN: con miles de partidas son muchos megas en cada visita, y la lista no lo necesita.
      .select('id, played_at, played_ts, speed, user_color, account, opponent, opponent_elo, result, source, source_id, game_deviations(repertoire_id, kind, ply, epd, expected, played, book_plies)')
      .order('played_at', { ascending: false, nullsFirst: false })
      .order('id') // desempate: sin él, partidas del mismo día pueden repetirse o perderse entre páginas
      .range(from, from + 999);
    if (uid) q = q.eq('user_id', uid);
    const { data, error } = await q;
    if (error) throw error;
    for (const r of data ?? []) {
      const d = (r.game_deviations as unknown as Record<string, unknown>[])[0];
      out.push({
        ...(r as unknown as StoredGame),
        deviation: d ? {
          repertoire_id: d.repertoire_id as string, kind: d.kind as GameDeviation['kind'], ply: d.ply as number,
          epd: d.epd as string, expected: (d.expected as string[]) ?? [], played: (d.played as string) ?? null, bookPlies: (d.book_plies as number) ?? 0,
        } : null,
      });
    }
    if (!data || data.length < 1000) break;
    onProgress?.(out.length);
  }
  return out;
}

export async function deleteAllGames() {
  const { error } = await db().from('games').delete().not('id', 'is', null);
  if (error) throw error;
}

export { parseGames };

/** PGN de un estudio público o no listado de Lichess (o de uno de sus capítulos). */
export async function fetchLichessStudy(study: string, chapter?: string): Promise<string> {
  const path = chapter ? `${study}/${chapter}` : study;
  const params = new URLSearchParams({ clocks: 'false', comments: 'false', orientation: 'true' });
  let res: Response;
  try {
    res = await fetch(`https://lichess.org/api/study/${path}.pgn?${params}`, { headers: { Accept: 'application/x-chess-pgn' } });
  } catch {
    throw new Error(t('errores.estudioConexion'));
  }
  if (res.status === 403 || res.status === 404) throw new Error(t('errores.estudioNoEncontrado'));
  if (res.status === 429) throw new Error(t('errores.lichessEsperaReintento'));
  if (!res.ok) throw new Error(t('errores.lichessError', { status: res.status }));
  return res.text();
}

/** El PGN de una partida (la lista no lo trae: se pide al abrirla). */
export async function loadGamePgn(id: string): Promise<string> {
  return cached(`pgn:${id}`, async () => {
    const { data, error } = await db().from('games').select('pgn').eq('id', id).single();
    if (error) throw error;
    return data.pgn as string;
  }, (v) => v, (v) => v);
}

/** Filtros de Estadísticas. season: año en que empieza la temporada (2025 = 2025-26, de julio a junio). */
export interface StatsFilters { account?: string; speed?: string; source?: string; season?: string; repertoire?: string }
export interface Tally4 { games: number; win: number; draw: number; loss: number }
export interface StatsTotal extends Tally4 {
  elo: number | null; elo_sum: number; elo_n: number;
  /** Partidas que llevan repertorio; sobre ellas se cuenta lo de abajo */
  with_book: number; mine: number; gap: number; end: number; inside: number;
  /** Medias jugadas en el libro, sumadas */
  book_plies: number;
}
/** Donde te sales (mine), donde se sale el rival (gap) o donde acaba tu libro (end). played: lo jugado y cuántas veces. */
export interface StatsSpot extends Tally4 {
  kind: 'mine' | 'gap' | 'end'; repertoire_id: string; epd: string; ply: number;
  expected: string[]; played: Record<string, number>; last: string | null;
}
/** Partidas que salen del libro en una posición: sirve para poner nombre a la apertura. */
export interface StatsOpeningRow extends Tally4 { repertoire_id: string; epd: string; elo_sum: number; elo_n: number }
export interface StatsSummary {
  total: StatsTotal;
  byColor: (Tally4 & { key: Color })[];
  bySpeed: (Tally4 & { key: Speed })[];
  byRep: (Tally4 & { key: string; mine: number; book_plies: number })[];
  mine: StatsSpot[];
  gaps: StatsSpot[];
  ends: StatsSpot[];
  openings: StatsOpeningRow[];
  /** Las partidas de las aperturas que no caben en la lista anterior, juntas, para que los totales cuadren */
  openings_other: Tally4 & { elo_sum: number; elo_n: number };
  /** Cuántas posiciones hay en cada lista (las listas llevan las 100 más repetidas) */
  counts: { mine: number; gaps: number; ends: number };
  seasons: number[];
}

const EMPTY_TOTAL: StatsTotal = { games: 0, win: 0, draw: 0, loss: 0, elo: null, elo_sum: 0, elo_n: 0, with_book: 0, mine: 0, gap: 0, end: 0, inside: 0, book_plies: 0 };

/** Lo que viene del servidor puede traer null donde la app espera una lista
 *  (p. ej. una salida del libro guardada sin "lo que dice el libro"). */
export function normalizeStats(d: StatsSummary): StatsSummary {
  const list = <T,>(v: T[] | null | undefined) => v ?? [];
  const spots = (v: StatsSpot[] | null | undefined) => list(v).map((s) => ({ ...s, expected: s.expected ?? [], played: s.played ?? {} }));
  return { ...d, total: { ...EMPTY_TOTAL, ...(d.total ?? {}) }, byColor: list(d.byColor), bySpeed: list(d.bySpeed), byRep: list(d.byRep),
    mine: spots(d.mine), gaps: spots(d.gaps), ends: spots(d.ends), openings: list(d.openings), seasons: list(d.seasons),
    openings_other: d.openings_other ?? { games: 0, win: 0, draw: 0, loss: 0, elo_sum: 0, elo_n: 0 },
    counts: d.counts ?? { mine: d.mine?.length ?? 0, gaps: d.gaps?.length ?? 0, ends: d.ends?.length ?? 0 } };
}

const cleanFilters = (filters: StatsFilters) => Object.fromEntries(Object.entries(filters).filter(([, v]) => v));

/** Las estadísticas, calculadas en el servidor. Las mismas para todos tus repertorios y para cada uno (filtro repertoire). */
export async function statsSummary(filters: StatsFilters): Promise<StatsSummary> {
  const clean = cleanFilters(filters);
  return cached(`stats:${JSON.stringify(clean)}`, async () => {
    if (navigator.onLine === false) throw new Error('Failed to fetch');
    const { data, error } = await db().rpc('stats_summary', { p_filters: clean });
    if (error) throw error;
    return normalizeStats(data as StatsSummary);
  }, (v) => v, (v) => normalizeStats(v));
}

/** Un punto de la evolución: por trimestre, temporada o año. book_plies: media de medias jugadas en el libro. */
export interface ProgressRow { key: string; games: number; mine_pct: number | null; book_plies: number | null; win: number; draw: number; loss: number }
/** La evolución en el tiempo. No lleva el filtro de temporada: se compara precisamente a lo largo del tiempo. */
export async function statsProgress(filters: StatsFilters, period: 'quarter' | 'season' | 'year'): Promise<ProgressRow[]> {
  const clean = cleanFilters(filters);
  return cached(`stats:progreso:${period}:${JSON.stringify(clean)}`, async () => {
    if (navigator.onLine === false) throw new Error('Failed to fetch');
    const { data, error } = await db().rpc('stats_progress', { p_filters: clean, p_period: period });
    if (error) throw error;
    return (data ?? []) as ProgressRow[];
  }, (v) => v, (v) => v ?? []);
}

export interface HardMove { epd: string; to_epd: string; failures: number; attempts: number; san: string; repertoire_id: string; color: Color }
export interface StudySummary {
  weeks: { week: string; reviews: number; good: number }[]; learned: number; learning: number; hardest: HardMove[];
}
/** Tu estudio: repasos de las últimas semanas, jugadas aprendidas y las que más te cuestan. */
export async function studySummary(filters: StatsFilters = {}): Promise<StudySummary> {
  const clean = cleanFilters({ repertoire: filters.repertoire });
  return cached(`stats:estudio:${JSON.stringify(clean)}`, async () => {
    if (navigator.onLine === false) throw new Error('Failed to fetch');
    const { data, error } = await db().rpc('study_summary', { p_filters: clean });
    if (error) throw error;
    const d = data as Partial<StudySummary>;
    return { weeks: d.weeks ?? [], learned: d.learned ?? 0, learning: d.learning ?? 0, hardest: d.hardest ?? [] };
  }, (v) => v, (v) => v);
}

export interface UncoveredRow { epd: string; san: string; uci: string; freq: number; color: Color; repertoire_id: string | null }
/**
 * Lo que más te puede salir y tu libro no tiene (según Lichess), calculado en el servidor para todos tus
 * repertorios o para uno (filtro `repertoire`). Las 12 de mayor frecuencia, con los dos colores mezclados.
 */
export async function uncoveredSummary(filters: StatsFilters = {}): Promise<UncoveredRow[]> {
  const clean = cleanFilters({ repertoire: filters.repertoire });
  return cached(`stats:nocubres:${JSON.stringify(clean)}`, async () => {
    if (navigator.onLine === false) throw new Error('Failed to fetch');
    const { data, error } = await db().rpc('uncovered_summary', { p_filters: clean });
    if (error) throw error;
    return (data ?? []) as UncoveredRow[];
  }, (v) => v, (v) => v ?? []);
}
