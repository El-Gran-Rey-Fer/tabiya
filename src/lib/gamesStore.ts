import { t } from '../i18n';
// Partidas en Supabase: cuentas, importación, posiciones de cada partida y fallos al repaso.
// Dónde se sale cada partida del libro lo calcula el servidor (game_exits), siempre con el libro de hoy.

import { useSyncExternalStore } from 'react';
import { supabase } from './supabase';
import { eloPair, fingerprint, gamePositions, parseGames, userColor, type GameDeviation, type ParsedGame, type Speed } from './games';
import type { Color, Repertoire } from './repertoire';
import { cardKey, gameFail, gameHit, grade, isNew, postponed, type CardRow } from './srs';
import { cached, cachedFast, flushReviews, listRepertoires, loadCards, loadRepertoire, saveReview, type FastOptions, type RepertoireSummary } from './store';
import { isNetworkError, localUser, queued } from './local';
import { gameReview } from './gameReview';
import { readGamesCountAsReview } from './useStudySettings';
import { EXIT_BATCH_START, isStatementTimeout, reduceExitBatch } from './exitBatch';
import { extendFromHistory, type HistoryDay } from './srs';

function db() {
  if (!supabase) throw new Error(t('errores.sinSupabase'));
  return supabase;
}

// --- Cuentas y nombres ------------------------------------------------------

export interface Account { kind: 'lichess' | 'name'; value: string; synced_at: string | null }

export async function listAccounts(opts?: FastOptions<Account[]>): Promise<Account[]> {
  return cachedFast('accounts', fetchAccounts, (v) => v, (v) => v, () => true, opts);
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
export const DEFAULT_LICHESS: LichessOptions = { amount: 'last', last: 500, sinceDate: '', speeds: ['bullet', 'blitz', 'rapid', 'classical', 'correspondence'], rated: true, casual: true };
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

async function loadAllRepertoires(list: RepertoireSummary[]): Promise<LoadedRep[]> {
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

/** Id del fallo de una partida en el historial: el mismo al importar y al reprocesar, para no contarlo dos veces. */
export const gameFailId = (gameId: string, repId: string, to: string) => stableUuid(`${gameId}:fail:${repId}:${to}`);

const gameTime = (g: ParsedGame) => (g.playedAt ? new Date(g.playedAt) : g.date ? new Date(`${g.date}T12:00:00Z`) : undefined);

/** Una salida tuya del libro (kind 'mine') en una partida recién importada. */
export interface BookExit { gameId: string; color: Color; epd: string; played: string | null; at: Date; speed?: string | null }
/** Una jugada tuya del libro que cuenta como fallo, en el repertorio al que se apunta el repaso. */
export interface ReviewFailure { gameId: string; repId: string; epd: string; to: string; at: Date; played: string | null; speed?: string | null }

/**
 * Qué fallos se registran al importar. De las salidas tuyas, por posición y color solo la más
 * reciente (por fecha de partida). En esa posición falla cada jugada tuya (`ours`) del libro de ese
 * color: los repertorios de ese color unidos, sin repetir por destino; el repaso se apunta al primer
 * repertorio (menor id) que tenga esa jugada.
 */
export function reviewFailures(exits: BookExit[], reps: { id: string; rep: Repertoire }[]): ReviewFailure[] {
  const latest = new Map<string, BookExit>();
  for (const x of exits) {
    const k = `${x.color} ${x.epd}`;
    const prev = latest.get(k);
    if (!prev || prev.at < x.at) latest.set(k, x);
  }
  const sorted = [...reps].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const out: ReviewFailure[] = [];
  for (const x of latest.values()) {
    const seen = new Set<string>();
    for (const r of sorted) {
      if (r.rep.color !== x.color) continue;
      for (const m of r.rep.moves.get(x.epd) ?? []) {
        if (!m.ours || seen.has(m.to)) continue;
        seen.add(m.to);
        out.push({ gameId: x.gameId, repId: r.id, epd: x.epd, to: m.to, at: x.at, played: x.played, speed: x.speed });
      }
    }
  }
  return out;
}

const chunks = <T,>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

export interface PositionsRow { game_id: string; epds: string[]; sans: string[] }

/**
 * La fila de posiciones de una partida. Si el PGN no se puede leer entero (jugada ilegal, jugada nula...),
 * solo se guarda la posición inicial: el servidor la deja sin libro en vez de dar por buena una partida
 * cortada (que saldría como "dentro del libro" sin serlo).
 */
export function positionsRow(gameId: string, pgn: string): PositionsRow {
  const p = gamePositions(pgn);
  return p.complete ? { game_id: gameId, epds: p.epds, sans: p.sans } : { game_id: gameId, epds: p.epds.slice(0, 1), sans: [] };
}

/** Trozo de subida de posiciones: un upsert de 200 partidas pesaba ~1 MB y un 413 dejaría el relleno en error para siempre. */
const SAVE_CHUNK = 50;

/** Guarda las posiciones de las partidas (para que el servidor calcule dónde se salen del libro). */
async function savePositions(rows: PositionsRow[]) {
  for (const part of chunks(rows, SAVE_CHUNK)) {
    const { error } = await db().from('game_positions').upsert(part, { onConflict: 'game_id' });
    if (error) throw error;
  }
}

/** Dónde sale del libro cada una de esas partidas (las que tienen libro), calculado en el servidor. */
async function fetchExits(ids: string[]): Promise<{ game_id: string; kind: GameDeviation['kind']; epd: string; played: string | null }[]> {
  const out: { game_id: string; kind: GameDeviation['kind']; epd: string; played: string | null }[] = [];
  for (const part of chunks(ids, 200)) {
    const { data, error } = await db().rpc('game_exits', { p_game_ids: part });
    if (error) throw error;
    out.push(...((data ?? []) as typeof out));
  }
  return out;
}

/**
 * Guarda las partidas tuyas (según tus cuentas y nombres), con sus posiciones. Las repetidas se ignoran.
 * Dónde se salió cada una del libro lo calcula el servidor; `withRepertoire` cuenta las que tienen libro.
 * Con toReview, cada vez que te saliste tú del libro esa posición cuenta como fallo y vuelve antes al
 * repaso (si la partida es posterior a tu último repaso).
 */
export async function importGames(parsed: ParsedGame[], identities: string[], opts: { source: 'pgn' | 'lichess'; toReview: boolean }): Promise<ImportResult> {
  const result: ImportResult = { added: 0, duplicates: 0, notMine: 0, withRepertoire: 0, toReview: 0 };
  const mine: { g: ParsedGame; color: Color; account: string; sourceId: string }[] = [];
  for (const g of parsed) {
    const color = userColor(g, identities);
    if (!color) { result.notMine++; continue; }
    const sourceId = opts.source === 'lichess' && g.lichessId ? g.lichessId : await fingerprint(g);
    mine.push({ g, color, account: color === 'white' ? g.white : g.black, sourceId });
  }

  const exits: BookExit[] = [];
  for (const chunk of chunks(mine, 200)) {
    const rows = chunk.map(({ g, color, account, sourceId }) => ({
      pgn: g.pgn, played_at: g.date ?? null, played_ts: g.playedAt ?? null, time_control: g.timeControl ?? null,
      speed: g.speed ?? null, user_color: color, account,
      opponent: color === 'white' ? g.black : g.white,
      opponent_elo: eloPair(g, color).opponent,
      user_elo: eloPair(g, color).user,
      result: g.result ?? null, source: opts.source, source_id: sourceId,
    }));
    const { data, error } = await db().from('games')
      .upsert(rows, { onConflict: 'user_id,source,source_id', ignoreDuplicates: true })
      .select('id, source_id');
    if (error) throw error;
    const inserted = new Map((data ?? []).map((r) => [r.source_id as string, r.id as string]));
    result.added += inserted.size;
    result.duplicates += chunk.length - inserted.size;

    const fresh = new Map<string, { color: Color; at: Date | undefined; speed: string | null }>();
    const positions: PositionsRow[] = [];
    for (const m of chunk) {
      const id = inserted.get(m.sourceId);
      if (!id) continue;
      fresh.set(id, { color: m.color, at: gameTime(m.g), speed: m.g.speed ?? null });
      positions.push(positionsRow(id, m.g.pgn));
    }
    if (!positions.length) continue;
    await savePositions(positions);
    const found = await fetchExits([...fresh.keys()]);
    result.withRepertoire += found.length;
    if (!opts.toReview) continue;
    for (const x of found) {
      const g = fresh.get(x.game_id);
      if (x.kind === 'mine' && g?.at) exits.push({ gameId: x.game_id, color: g.color, epd: x.epd, played: x.played, at: g.at, speed: g.speed });
    }
  }
  void startGamesReview();
  if (!exits.length) return result;

  // Que tus salidas vuelvan al repaso: una vez por posición, con la partida más reciente, y solo si es
  // posterior a tu último repaso de esa posición. Cuenta como fallo de cada jugada tuya del libro en esa
  // posición (no jugaste ninguna).
  const failures = reviewFailures(exits, await loadAllRepertoires(await listRepertoires()));
  const cards: Map<string, CardRow> = await loadCards();
  const counted = new Set<string>();
  for (const f of failures) {
    const k = cardKey(f.epd, f.to);
    const prev = cards.get(k);
    const last = prev?.fsrs?.last_review ? new Date(prev.fsrs.last_review) : undefined;
    if (last && last >= f.at) continue;
    const row = grade(prev, f.epd, false, f.at, f.to);
    // Que vuelva ya al repaso, aunque la partida sea antigua.
    const due = new Date(Math.min(new Date(row.due!).getTime(), Date.now()));
    const card = { ...row, due: due.toISOString(), fsrs: row.fsrs ? { ...row.fsrs, due } : null };
    cards.set(k, card);
    await saveReview(f.repId, card, {
      correct: false, source: 'game', responseMs: 0, at: f.at, played: f.played ?? undefined, gameSpeed: f.speed ?? null,
      id: await gameFailId(f.gameId, f.repId, f.to),
    });
    counted.add(`${f.gameId} ${f.epd}`);
  }
  result.toReview = counted.size;
  void startGamesReview();
  return result;
}

// --- Partidas como repaso -------------------------------------------------------
// Con el ajuste games_count_as_review encendido, cada partida aún sin aplicar (de la más antigua a la más
// nueva) repasa tus jugadas del libro con la fecha de la partida. Un acierto cuenta como aprendido aunque la tarjeta no se haya estudiado; los fallos solo tocan tarjetas ya estudiadas.

const REVIEW_BATCH = 50;
/** Versión de las reglas con que se aplicó cada partida (2: los aciertos sin estudiar cuentan y solo se marca al subir el repaso; 3: también cuentan los aciertos de partidas anteriores al último repaso; 4: plazos desde hoy, creciendo con los aciertos, y el fallo en partida cuenta como en estudio; 5: también cuentan los fallos con la tarjeta nueva o más reciente que la partida) */
const REVIEW_RULES = 5;

interface GameToReview { game_id: string; user_color: Color; speed: string | null; played: string | null; epds: string[]; sans: string[] }

/** Aplica una partida a las tarjetas (`cards` se actualiza). Devuelve cuántas tarjetas tocó. */
export async function applyGameReview(g: GameToReview, reps: LoadedRep[], cards: Map<string, CardRow>, now: Date): Promise<number> {
  if (!g.played) return 0;
  const at = new Date(g.played);
  const { hits, failures } = gameReview({ gameId: g.game_id, color: g.user_color, at, speed: g.speed, positions: g, reps });
  let touched = 0;
  // Una partida más antigua que el último repaso de la tarjeta no cambia su programación, pero sí cuenta el acierto.
  const newer = (prev: CardRow | undefined) => !!prev?.fsrs?.last_review && new Date(prev.fsrs.last_review) >= at;
  const fresh = (prev: CardRow | undefined) => !!prev && !isNew(prev) && !!prev.fsrs && !newer(prev);
  for (const h of hits) {
    const k = cardKey(h.epd, h.to);
    const prev = cards.get(k);
    if (prev && newer(prev)) {
      // Partida más antigua que el último repaso: la tarjeta no se toca (el servidor tampoco pisa una más reciente),
      // pero el acierto se cuenta en el historial, con id estable para no duplicarlo al reprocesar.
      await saveReview(h.repId, prev, { correct: true, source: 'game', responseMs: 0, at, gameSpeed: g.speed, id: await stableUuid(`${g.game_id}:ok:${h.repId}:${h.to}`) });
      touched++;
      continue;
    }
    // Sin estudiar: queda aprendida. Estudiada: el plazo crece como en estudio. Siempre contado desde hoy.
    const card = gameHit(prev, h.epd, h.to, at, now);
    cards.set(k, card);
    await saveReview(h.repId, card, { correct: true, source: 'game', responseMs: 0, at, gameSpeed: g.speed, id: await stableUuid(`${g.game_id}:ok:${h.repId}:${h.to}`) });
    touched++;
    // Vale cualquiera: se aplazan tus otras jugadas de esa posición en los repertorios que tienen la jugada.
    for (const { rep } of reps) {
      if (rep.color !== g.user_color) continue;
      const ours = (rep.moves.get(h.epd) ?? []).filter((m) => m.ours);
      if (!ours.some((m) => m.to === h.to)) continue;
      for (const m of ours) {
        if (m.to === h.to) continue;
        const key = cardKey(h.epd, m.to);
        const other = cards.get(key);
        // Repasada o vista después de la partida: no se toca.
        if (newer(other) || (other?.seen && new Date(other.seen) >= at)) continue;
        const later = postponed(other, card.due!);
        if (!later) continue;
        cards.set(key, later);
        await saveReview(h.repId, later, { correct: true, source: 'game', responseMs: 0, at, log: false });
      }
    }
  }
  for (const f of failures) {
    const k = cardKey(f.epd, f.to);
    const prev = cards.get(k);
    if (!fresh(prev) || !prev?.fsrs) {
      // Tarjeta nueva, solo vista o con un repaso más reciente: no se toca su programación, pero el fallo
      // cuenta en el historial (id estable, no se duplica al reprocesar).
      const card: CardRow = prev ?? { epd: f.epd, to: f.to, fsrs: null, due: null, successes: 0, failures: 0, streak: 0 };
      await saveReview(f.repId, card, {
        correct: false, source: 'game', responseMs: 0, at, played: f.played ?? undefined, gameSpeed: g.speed,
        id: await gameFailId(g.game_id, f.repId, f.to),
      });
      touched++;
      continue;
    }
    // Como un fallo en estudio: acorta el plazo y vuelve a tocar ya.
    const card = gameFail(prev, f.epd, f.to, at, now);
    cards.set(k, card);
    await saveReview(f.repId, card, {
      correct: false, source: 'game', responseMs: 0, at, played: f.played ?? undefined, gameSpeed: g.speed,
      id: await gameFailId(g.game_id, f.repId, f.to),
    });
    touched++;
  }
  return touched;
}

// --- Plazos con todo el historial -------------------------------------------
// Las partidas anteriores al último repaso de una tarjeta quedan en el historial pero no mueven su plazo.
// Al acabar de aplicar partidas (y una vez para lo ya aplicado) se recalcula el plazo con todo.

export interface CardHistory {
  repertoire_id: string;
  /** Última escritura de la tarjeta: si cambia mientras tanto, el servidor no la pisa */
  updated_at: string;
  card: CardRow;
  days: HistoryDay[];
}

const DUE_KEY = 'tabiya-plazos-historial';
const HISTORY_PAGE = 200;

/** Alarga los plazos que se quedan cortos según el historial. Con `force` falso, solo si nunca se ha hecho aquí. */
export async function extendDueFromHistory(force: boolean): Promise<void> {
  const mark = `${DUE_KEY}:${localUser() ?? ''}`;
  try {
    if (!force && localStorage.getItem(mark)) return;
    localStorage.removeItem(mark); // si se corta a medias, se repite entero la próxima vez
  } catch { /* sin almacenamiento: se recalcula, que no cambia nada de más */ }
  // Con repasos aún sin subir, el servidor va por detrás: se deja para otro momento.
  await flushReviews();
  if ((await queued()).length) return;
  let after: string | null = null;
  for (;;) {
    const { data, error } = await db().rpc('card_histories', { p_after: after, p_limit: HISTORY_PAGE });
    if (error) throw error;
    const page = data as { next: string | null; cards: CardHistory[] } | null;
    for (const h of page?.cards ?? []) {
      const card = extendFromHistory(h.card, h.days);
      // Fechada como la última escritura: si has repasado la tarjeta mientras tanto, gana ese repaso.
      if (card) await saveReview(h.repertoire_id, card, { correct: true, source: 'game', responseMs: 0, log: false, at: new Date(h.updated_at) });
    }
    after = page?.next ?? null;
    if (!after) break;
    await yieldNow();
  }
  try { localStorage.setItem(mark, '1'); } catch { /* idem */ }
}

export interface ReviewProgress {
  /** Partidas por aplicar (null hasta saberlo) */
  pending: number | null;
  /** Partidas que había al empezar a contar (para el porcentaje); null hasta saberlo */
  total: number | null;
  running: boolean;
  /** Un fallo que no es de red. Sin error y sin correr, con pending > 0, está en pausa */
  error: string | null;
}
let reviewState: ReviewProgress = { pending: null, total: null, running: false, error: null };
const reviewListeners = new Set<() => void>();
function setReview(p: Partial<ReviewProgress>) { reviewState = { ...reviewState, ...p }; reviewListeners.forEach((fn) => fn()); }
export const getReviewProgress = () => reviewState;
export function subscribeReview(fn: () => void) { reviewListeners.add(fn); return () => { reviewListeners.delete(fn); }; }
/** Cómo va el reprocesado de partidas como repaso (para Ajustes y Estadísticas). */
export function useGamesReviewProgress(): ReviewProgress {
  return useSyncExternalStore(subscribeReview, getReviewProgress, getReviewProgress);
}
/** Solo para pruebas */
export function resetReviewProgress() { reviewState = { pending: null, total: null, running: false, error: null }; }

const TOTAL_KEY = 'tabiya-reprocesado-total';
function forgetTotal() { try { localStorage.removeItem(TOTAL_KEY); } catch { /* sin almacenamiento */ } }
/** Total de la tanda para el porcentaje. Se guarda en el dispositivo para que no vuelva a 0 al recargar. */
function totalGuardado(n: number): number {
  if (n <= 0) { forgetTotal(); return 0; }
  let guardado = 0;
  try { guardado = Number(localStorage.getItem(TOTAL_KEY)) || 0; } catch { /* sin almacenamiento: se cuenta desde aquí */ }
  const total = guardado >= n ? guardado : Math.max(reviewState.total ?? 0, n);
  try { localStorage.setItem(TOTAL_KEY, String(total)); } catch { /* idem */ }
  return total;
}

let reviewing: Promise<void> | null = null;
/** Procesa por tandas las partidas sin aplicar. Con el ajuste apagado no hace nada. Una sola a la vez. */
export function startGamesReview(): Promise<void> {
  if (!supabase || navigator.onLine === false || !readGamesCountAsReview()) return Promise.resolve();
  reviewing ??= (async () => {
    setReview({ running: true, error: null });
    try {
      try {
        const { data, error } = await db().rpc('games_review_pending_count');
        if (!error) { const n = Number(data ?? 0); setReview({ pending: n, total: totalGuardado(n) }); }
      } catch { /* el recuento es solo informativo */ }
      // Los repertorios y las tarjetas solo se cargan si hay alguna partida por aplicar (con el ajuste
      // encendido por defecto, casi siempre no la hay y no se descarga nada).
      let reps: LoadedRep[] | undefined;
      let cards: Map<string, CardRow> | undefined;
      let applied = 0;
      for (;;) {
        if (!readGamesCountAsReview()) return;
        const { data, error } = await db().rpc('games_to_review', { p_limit: REVIEW_BATCH });
        if (error) throw error;
        const batch = (data ?? []) as GameToReview[];
        if (!batch.length) {
          setReview({ pending: 0 }); forgetTotal();
          // Si falla (sin red, servidor sin la función), queda sin marcar y se reintenta otro día.
          await extendDueFromHistory(applied > 0).catch((e) => console.warn('No se pudieron recalcular los plazos:', errMsg(e)));
          return;
        }
        reps ??= await loadAllRepertoires(await listRepertoires());
        cards ??= new Map(await loadCards());
        for (const g of batch) await applyGameReview(g, reps, cards, new Date());
        // Solo se dan por aplicadas cuando sus repasos ya han subido: si siguen en cola (sin red), se para
        // y se reintenta en la próxima ejecución (queda en pausa: sin error y con pending > 0).
        for (let i = 0; i < 3 && (await queued()).length; i++) await flushReviews();
        if ((await queued()).length) return;
        const { error: e2 } = await db().from('game_review_applied')
          .upsert(batch.map((g) => ({ game_id: g.game_id, rules: REVIEW_RULES })), { onConflict: 'game_id,user_id' });
        if (e2) throw e2;
        applied += batch.length;
        const left = reviewState.pending;
        setReview({ pending: left === null ? null : Math.max(0, left - batch.length) });
        await yieldNow();
      }
    } catch (e) {
      console.warn('No se pudieron aplicar las partidas como repaso:', e instanceof Error ? e.message : e);
      if (!isNetworkError(e)) setReview({ error: errMsg(e) });
    } finally {
      reviewing = null;
      setReview({ running: false });
    }
  })();
  return reviewing;
}

/** Reanuda el reprocesado si quedó a medias. Con un fallo que no es de red, solo un reintento por visibilidad. */
export function resumeGamesReview(reason: 'online' | 'visible'): Promise<void> {
  const { pending, running, error } = reviewState;
  if (running || !pending) return Promise.resolve();
  if (error && reason === 'online') return Promise.resolve();
  return startGamesReview();
}

// --- Relleno de posiciones ----------------------------------------------------
// Las partidas importadas antes de este cambio no tienen sus posiciones guardadas. La app las rellena
// sola, una vez, desde el PGN de cada una, en trozos y cediendo el hilo entre ellos.

export interface PositionsProgress {
  total: number; done: number; running: boolean;
  /** Sube cada ~2000 partidas y al acabar: las pantallas que lo leen vuelven a cargar sus datos */
  reloads: number;
  /** Un fallo que no es de red (los de red se reintentan en la sesión siguiente) */
  error: string | null;
}
const IDLE: PositionsProgress = { total: 0, done: 0, running: false, reloads: 0, error: null };
let state: PositionsProgress = IDLE;
const listeners = new Set<() => void>();
function setState(p: Partial<PositionsProgress>) { state = { ...state, ...p }; listeners.forEach((fn) => fn()); }

export const getPositionsProgress = () => state;
export function subscribePositions(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
/** Cómo va el relleno (para el aviso en Partidas y Estadísticas). */
export function usePositionsProgress(): PositionsProgress {
  return useSyncExternalStore(subscribePositions, getPositionsProgress, getPositionsProgress);
}

export interface BackfillDeps {
  count: () => Promise<number>;
  missing: (limit: number) => Promise<{ id: string; pgn: string }[]>;
  save: (rows: PositionsRow[]) => Promise<void>;
  online: () => boolean;
  /** Cede el hilo para que la pantalla no se congele */
  yieldThread: () => Promise<void>;
}

const BACKFILL_CHUNK = 200;
/** Cada cuántas partidas se cede el hilo dentro de un trozo (en el móvil, leer 200 PGN seguidos congela la pantalla) */
const YIELD_EVERY = 20;
const RELOAD_EVERY = 2000;
/** Usuarios cuyo relleno ya acabó en esta pestaña (otra cuenta en la misma pestaña sí se rellena) */
const finishedFor = new Set<string>();

/** Cede el hilo: scheduler.yield si existe; si no, un setTimeout 0. */
const yieldNow = (): Promise<void> => {
  const sch = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  return sch?.yield ? sch.yield() : new Promise<void>((r) => setTimeout(r, 0));
};

const realDeps: BackfillDeps = {
  count: async () => {
    const { data, error } = await db().rpc('games_missing_count');
    if (error) throw error;
    return Number(data ?? 0);
  },
  missing: async (limit) => {
    const { data, error } = await db().rpc('games_missing_positions', { p_limit: limit });
    if (error) throw error;
    return (data ?? []) as { id: string; pgn: string }[];
  },
  save: savePositions,
  online: () => navigator.onLine !== false,
  yieldThread: yieldNow,
};

const errMsg = (e: unknown) => (e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e));

/**
 * Rellena las posiciones de las partidas que aún no las tienen. Una vez por sesión de la app: si ya
 * corre, o ya acabó, no hace nada. Sin conexión no empieza; un error de red lo detiene en silencio (se
 * reintenta en la sesión siguiente) y los demás errores quedan en `error`.
 */
export async function startPositionsBackfill(uid: string, deps: BackfillDeps = realDeps): Promise<void> {
  if (state.running || finishedFor.has(uid) || !deps.online()) return;
  let done = 0;
  let sinceReload = 0;
  setState({ running: true, error: null });
  try {
    const total = await deps.count();
    if (total === 0) { finishedFor.add(uid); return; }
    setState({ total, done: 0 });
    const seen = new Set<string>();
    for (;;) {
      const rows = await deps.missing(BACKFILL_CHUNK);
      if (!rows.length) break;
      // Si el servidor devuelve otra vez lo ya guardado, no se avanza: mejor parar que dar vueltas.
      if (rows.every((r) => seen.has(r.id))) throw new Error('games_missing_positions devuelve partidas ya guardadas');
      rows.forEach((r) => seen.add(r.id));
      const out: PositionsRow[] = [];
      for (const r of rows) {
        out.push(positionsRow(r.id, r.pgn));
        if (out.length % YIELD_EVERY === 0) await deps.yieldThread();
      }
      await deps.save(out);
      done += rows.length;
      sinceReload += rows.length;
      setState({ done, total: Math.max(total, done) });
      if (sinceReload >= RELOAD_EVERY) { sinceReload = 0; setState({ reloads: state.reloads + 1 }); }
      await deps.yieldThread();
    }
    finishedFor.add(uid);
  } catch (e) {
    if (!isNetworkError(e)) setState({ error: errMsg(e) });
  } finally {
    // Al acabar (o al pararse con algo hecho), que las pantallas vuelvan a cargar.
    setState({ running: false, ...(done > 0 ? { reloads: state.reloads + 1 } : {}) });
  }
}

/** Solo para las pruebas: vuelve al estado de una sesión nueva. */
export function resetPositionsBackfill() { finishedFor.clear(); state = IDLE; listeners.forEach((fn) => fn()); }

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
  /** `repertoire_id` es solo una pista (un repertorio de ese color que tiene la posición), no "el" repertorio de la partida */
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
export async function gamesPage(filters: GameFilters, offset = 0, limit = 100, onFresh?: (p: GamesPage) => void): Promise<GamesPage> {
  const clean = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
  return cachedFast(`games:${JSON.stringify(clean)}:${offset}:${limit}`, async () => {
    if (navigator.onLine === false) throw new Error('Failed to fetch');
    const { data, error } = await db().rpc('games_page', { p_filters: clean, p_offset: offset, p_limit: limit });
    if (error) throw error;
    const d = data as { total: number; sum: GamesSum; rows: PageRow[] };
    return { total: d.total, sum: d.sum, rows: d.rows.map(toGame) };
  }, (v) => v, (v) => v, () => true, { onFresh });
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
  kind: 'mine' | 'gap' | 'end';
  /** Con qué libro se juega esa posición: las filas se agrupan por posición y color, no por repertorio */
  user_color: Color;
  /** Solo una pista (el de menor id de ese color que tiene la posición): para nombrar la apertura, la línea y abrir el árbol si no hay más candidatos */
  repertoire_id: string;
  epd: string; ply: number;
  expected: string[]; played: Record<string, number>; last: string | null;
}
/** Partidas que salen del libro en una posición: sirve para poner nombre a la apertura. */
/** `repertoire_id` es solo una pista para dar nombre a la apertura (se agrupa por color y posición). */
export interface StatsOpeningRow extends Tally4 { user_color: Color; repertoire_id: string; epd: string; elo_sum: number; elo_n: number }
export interface StatsSummary {
  total: StatsTotal;
  byColor: (Tally4 & { key: Color })[];
  bySpeed: (Tally4 & { key: Speed })[];
  mine: StatsSpot[];
  gaps: StatsSpot[];
  ends: StatsSpot[];
  openings: StatsOpeningRow[];
  /** Las partidas de las aperturas que no caben en la lista anterior, juntas, para que los totales cuadren */
  openings_other: Tally4 & { elo_sum: number; elo_n: number };
  /** Cuántas posiciones hay en cada lista (las listas llevan las 10 más repetidas) */
  counts: { mine: number; gaps: number; ends: number };
  seasons: number[];
  /** true si las salidas del libro guardadas no están al día (el libro cambió o hay partidas nuevas): la
   *  pantalla puede avisar y pedir refreshGameExits(). Ausente en servidores sin la migración 20261221. */
  stale?: boolean;
}

/** Filas que enseña como mucho cada lista de Estadísticas (las más repetidas). El servidor ya manda solo estas. */
export const TOP = 10;
/** Tope defensivo del cliente: si el servidor (sin la migración aplicada, o una copia vieja en caché) manda más, se recorta. */
export const top = <T,>(list: T[]): T[] => (list.length > TOP ? list.slice(0, TOP) : list);

const EMPTY_TOTAL: StatsTotal = { games: 0, win: 0, draw: 0, loss: 0, elo: null, elo_sum: 0, elo_n: 0, with_book: 0, mine: 0, gap: 0, end: 0, inside: 0, book_plies: 0 };

/** Lo que viene del servidor puede traer null donde la app espera una lista
 *  (p. ej. una salida del libro guardada sin "lo que dice el libro"). */
export function normalizeStats(d: StatsSummary): StatsSummary {
  const list = <T,>(v: T[] | null | undefined) => v ?? [];
  const spots = (v: StatsSpot[] | null | undefined) => top(list(v)).map((s) => ({ ...s, expected: s.expected ?? [], played: s.played ?? {} }));
  const out = { ...d, total: { ...EMPTY_TOTAL, ...(d.total ?? {}) }, byColor: list(d.byColor), bySpeed: list(d.bySpeed),
    mine: spots(d.mine), gaps: spots(d.gaps), ends: spots(d.ends), openings: list(d.openings), seasons: list(d.seasons),
    openings_other: d.openings_other ?? { games: 0, win: 0, draw: 0, loss: 0, elo_sum: 0, elo_n: 0 },
    counts: d.counts ?? { mine: d.mine?.length ?? 0, gaps: d.gaps?.length ?? 0, ends: d.ends?.length ?? 0 } };
  delete (out as { byRep?: unknown }).byRep; // el servidor aún lo manda (vacío) por las apps antiguas; esta no lo usa
  return out;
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

/** Resultado de una tanda de refresh_game_exits. */
export interface ExitsBatch {
  /** Partidas calculadas en esta llamada */
  computed: number;
  /** Las que quedan por calcular: mientras sea mayor que 0, hay que repetir la llamada */
  remaining: number;
  /** El libro cambió durante la tanda (otro editor): la siguiente llamada vuelve a empezar */
  restart: boolean;
}

/** Normaliza la respuesta de la RPC (tolera un número suelto de una versión anterior o una respuesta vacía). */
export function normalizeExitsBatch(data: unknown): ExitsBatch {
  if (typeof data === 'number') return { computed: data, remaining: 0, restart: false };
  const d = (data ?? {}) as Partial<Record<keyof ExitsBatch, unknown>>;
  const n = (v: unknown) => (typeof v === 'number' && v > 0 ? v : 0);
  return { computed: n(d.computed), remaining: n(d.remaining), restart: d.restart === true };
}

/** Recalcula en el servidor, por tandas, las salidas del libro guardadas (tras cambiar un repertorio o importar
 *  partidas). Cada llamada hace una tanda y dice cuántas quedan: quien llama repite mientras `remaining > 0`.
 *  Es seguro repetirla. Si falla, lanza el error. */
export async function refreshGameExits(): Promise<ExitsBatch> {
  if (navigator.onLine === false) throw new Error('Failed to fetch');
  for (;;) {
    const { data, error } = await db().rpc('refresh_game_exits', { p_limit: exitBatchSize });
    if (!error) return normalizeExitsBatch(data);
    // Timeout: lo ya calculado queda guardado; se repite la misma tanda con la mitad de partidas.
    const smaller = isStatementTimeout(error) ? reduceExitBatch(exitBatchSize) : null;
    if (smaller === null) throw error;
    exitBatchSize = smaller;
  }
}
/** Tamaño de tanda que ha funcionado en esta sesión (baja solo si el servidor corta por tiempo). */
let exitBatchSize = EXIT_BATCH_START;
/** Solo para las pruebas: vuelve al tamaño de tanda inicial. */
export function resetExitBatchSize(): void { exitBatchSize = EXIT_BATCH_START; }

/** Un punto de la evolución, por mes o trimestre. Los % son de las partidas con libro, redondeados. book_plies: media de medias jugadas en el libro. */
export interface ProgressRow {
  key: string; games: number; end_pct: number | null; gap_pct: number | null; mine_pct: number | null;
  book_plies: number | null; win: number; draw: number; loss: number;
}
export type ProgressPeriod = 'month' | 'quarter';
/** La evolución en el tiempo. No lleva el filtro de temporada: se compara precisamente a lo largo del tiempo. */
export async function statsProgress(filters: StatsFilters, period: ProgressPeriod): Promise<ProgressRow[]> {
  const clean = cleanFilters(filters);
  return cached(`stats:progreso:${period}:${JSON.stringify(clean)}`, async () => {
    if (navigator.onLine === false) throw new Error('Failed to fetch');
    const { data, error } = await db().rpc('stats_progress', { p_filters: clean, p_period: period });
    if (error) throw error;
    return (data ?? []) as ProgressRow[];
  }, (v) => v, (v) => v ?? []);
}

/** Cómo sale cada partida del libro: 'end' = llegas al final (también "dentro"), 'gap' = se sale el rival, 'mine' = te sales tú. */
export type ExitKey = 'end' | 'gap' | 'mine';
export interface ExitSplitRow { key: ExitKey; games: number; win: number; draw: number; loss: number }
/** Partidas y resultados por caso de salida del libro (las partidas sin libro no cuentan). */
export async function statsExitSplit(filters: StatsFilters): Promise<ExitSplitRow[]> {
  const clean = cleanFilters(filters);
  return cached(`stats:salidas:${JSON.stringify(clean)}`, async () => {
    if (navigator.onLine === false) throw new Error('Failed to fetch');
    const { data, error } = await db().rpc('stats_exit_split', { p_filters: clean });
    if (error) throw error;
    return (data ?? []) as ExitSplitRow[];
  }, (v) => v, (v) => v ?? []);
}

export interface HardMove { epd: string; to_epd: string; failures: number; attempts: number; san: string; repertoire_id: string; color: Color }
export interface StudySummary {
  weeks: { week: string; reviews: number; good: number }[]; learned: number; learning: number; total: number; unseen: number; hardest: HardMove[];
}
/** Tu estudio: repasos de las últimas semanas, jugadas aprendidas y las que más te cuestan. */
export async function studySummary(filters: StatsFilters = {}): Promise<StudySummary> {
  const clean = cleanFilters({ repertoire: filters.repertoire });
  return cached(`stats:estudio:${JSON.stringify(clean)}`, async () => {
    if (navigator.onLine === false) throw new Error('Failed to fetch');
    const { data, error } = await db().rpc('study_summary', { p_filters: clean });
    if (error) throw error;
    const d = data as Partial<StudySummary>;
    return { weeks: d.weeks ?? [], learned: d.learned ?? 0, learning: d.learning ?? 0, total: d.total ?? 0, unseen: d.unseen ?? 0, hardest: d.hardest ?? [] };
  }, (v) => v, (v) => v);
}

export interface StudyStreak { current: number; best: number; today: boolean }
/** Racha de estudio (días seguidos con algún repaso), contada en el servidor con tu zona horaria. */
export async function studyStreak(): Promise<StudyStreak> {
  return cached('stats:racha', async () => {
    if (navigator.onLine === false) throw new Error('Failed to fetch');
    const { data, error } = await db().rpc('study_streak', { p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
    if (error) throw error;
    const d = (data ?? {}) as Partial<StudyStreak>;
    return { current: d.current ?? 0, best: d.best ?? 0, today: d.today ?? false };
  }, (v) => v, (v) => v);
}

export interface UncoveredRow { epd: string; san: string; uci: string; freq: number; color: Color; repertoire_id: string | null }
/** Recorte defensivo a las TOP de mayor frecuencia (el servidor ya las manda así). */
export const normalizeUncovered = (v: UncoveredRow[] | null | undefined): UncoveredRow[] => top(v ?? []);
export interface UncoveredCached {
  /** null: aún no hay nada guardado (distinto de [], calculado y sin huecos) */
  rows: UncoveredRow[] | null;
  /** true: falta un color, el libro cambió o lo guardado es viejo: hay que pedir refreshUncovered() */
  stale: boolean;
}
const normalizeUncoveredCached = (v: Partial<UncoveredCached> | null | undefined): UncoveredCached =>
  ({ rows: v?.rows == null ? null : normalizeUncovered(v.rows), stale: v?.stale ?? true });
/**
 * Lo que más te puede salir y tu libro no tiene (según Lichess), para todos tus repertorios o para uno
 * (filtro `repertoire`). Lee lo guardado en el servidor: las 10 de mayor frecuencia, con los dos colores
 * mezclados. Si `stale`, la pantalla pide refreshUncovered() y vuelve a leer.
 */
export async function uncoveredSummary(filters: StatsFilters = {}): Promise<UncoveredCached> {
  const clean = cleanFilters({ repertoire: filters.repertoire });
  return cached(`stats:nocubres:${JSON.stringify(clean)}`, async () => {
    if (navigator.onLine === false) throw new Error('Failed to fetch');
    const { data, error } = await db().rpc('uncovered_cached', { p_filters: clean });
    if (error) throw error;
    return normalizeUncoveredCached(data as Partial<UncoveredCached> | null);
  }, (v) => v, (v) => normalizeUncoveredCached(v));
}
/** Recalcula y guarda lo que no cubres, un color por llamada (cada cálculo es corto). Sin reintentos. */
export async function refreshUncovered(filters: StatsFilters = {}): Promise<void> {
  const clean = cleanFilters({ repertoire: filters.repertoire });
  if (navigator.onLine === false) throw new Error('Failed to fetch');
  for (const color of ['white', 'black'] as const) {
    const { error } = await db().rpc('refresh_uncovered', { p_filters: { ...clean, color } });
    if (error) throw error;
  }
}
