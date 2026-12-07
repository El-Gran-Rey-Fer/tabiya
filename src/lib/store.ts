import { t } from '../i18n';
// Guardado de repertorios en Supabase.
// La seguridad la pone la base de datos (RLS): aquí no se filtra por usuario,
// cada consulta devuelve solo lo que el usuario actual puede ver.

import { supabase } from './supabase';
import { promotedPriority, pruneFrom, type Color, type NoteShape, type PositionNote, type RepMove, type Repertoire } from './repertoire';
import { isEmptyNote } from './noteEdit';
import { cardKey, type CardRow } from './srs';
import { dequeue, enqueue, getLocal, isNetworkError, localUser, putLocal, queued, withQueued } from './local';

/**
 * Lee de Supabase y guarda una copia en el dispositivo; sin conexión, devuelve
 * la copia. Si no hay copia, avisa con un error claro.
 */
/** Avisos de "se está enseñando la copia del dispositivo porque no se pudo descargar". */
type StaleListener = (reason: string) => void;
const staleListeners = new Set<StaleListener>();
export function onStale(fn: StaleListener) { staleListeners.add(fn); return () => { staleListeners.delete(fn); }; }
const errText = (e: unknown) => (e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e));

export async function cached<T, S = T>(k: string, fetch: () => Promise<T>, toStore: (v: T) => S, fromStore: (v: S) => T, usable: (v: S) => boolean = () => true): Promise<T> {
  // Si el dispositivo sabe que no hay conexión, se va directo a la copia
  // (Supabase reintenta varias veces antes de rendirse: unos 7 segundos).
  if (navigator.onLine === false) {
    const local = await getLocal<S>(k).catch(() => undefined);
    if (local !== undefined) return fromStore(local);
  }
  try {
    const v = await fetch();
    putLocal(k, toStore(v)).catch(() => {}); // si el navegador no deja guardar, se sigue sin copia
    return v;
  } catch (e) {
    if (!isNetworkError(e)) throw e;
    const local = await getLocal<S>(k).catch(() => undefined);
    if (local === undefined) throw new Error(t('errores.sinCopia'));
    // Una copia que no sirve (p. ej. un repertorio guardado vacío) no se enseña: mejor el error.
    if (!usable(local)) throw e;
    if (navigator.onLine !== false) staleListeners.forEach((fn) => fn(errText(e)));
    return fromStore(local);
  }
}
const same = <T,>(v: T) => v;

/** Tarjetas antiguas de "vista con la flecha" sin ningún intento: no cuentan como repaso. */
export const onlySeen = (fsrs: unknown, r: { successes: number; failures: number; seen_at?: string | null }) => !fsrs && !r.successes && !r.failures && !r.seen_at;

export interface RepertoireSummary {
  id: string;
  name: string;
  color: Color;
  updatedAt: string;
  /** Jugadas del dueño del repertorio (no se cuentan las del rival). */
  moveCount: number;
}

interface MoveRow {
  repertoire_id: string;
  from_epd: string;
  uci: string;
  san: string;
  to_epd: string;
  ours: boolean;
  /** Orden entre jugadas de una misma posición (la de más, primero) */
  priority?: number;
  important?: boolean;
  no_study?: boolean;
}

/** Un EPD no lleva contadores de jugadas; para pintar el tablero bastan unos cualquiera. */
export const epdToFen = (epd: string) => `${epd} 0 1`;

export function toRows(repertoireId: string, rep: Repertoire): MoveRow[] {
  const rows: MoveRow[] = [];
  for (const list of rep.moves.values())
    // El orden del PGN se guarda: la primera de cada posición, la de más prioridad.
    list.forEach((m, i) => rows.push({
      repertoire_id: repertoireId, from_epd: m.from, uci: m.uci, san: m.san, to_epd: m.to, ours: m.ours,
      priority: m.priority ?? list.length - i, important: !!m.important, no_study: !!m.noStudy,
    }));
  return rows;
}

/** Fila de position_notes (nota del plan de una posición de un repertorio). */
export interface NoteRow {
  repertoire_id: string;
  epd: string;
  comment: string;
  shapes: NoteShape[];
}

export function toNoteRows(repertoireId: string, notes: Map<string, PositionNote> | undefined): NoteRow[] {
  return [...(notes ?? [])]
    .filter(([, n]) => n.text || n.shapes.length > 0)
    .map(([epd, n]) => ({ repertoire_id: repertoireId, epd, comment: n.text, shapes: n.shapes }));
}

export function fromRows(color: Color, root: string, rows: Omit<MoveRow, 'repertoire_id'>[], noteRows: Omit<NoteRow, 'repertoire_id'>[] = []): Repertoire {
  const positions = new Map<string, string>([[root, epdToFen(root)]]);
  const moves = new Map<string, RepMove[]>();
  for (const r of rows) {
    if (!positions.has(r.from_epd)) positions.set(r.from_epd, epdToFen(r.from_epd));
    if (!positions.has(r.to_epd)) positions.set(r.to_epd, epdToFen(r.to_epd));
    const list = moves.get(r.from_epd) ?? [];
    // El enroque puede venir guardado como e1g1 o e1h1: es la misma jugada si llega a la misma posición.
    if (list.some((m) => m.to === r.to_epd)) continue;
    list.push({ from: r.from_epd, to: r.to_epd, san: r.san, uci: r.uci, ours: r.ours, priority: r.priority ?? 0, important: !!r.important, noStudy: !!r.no_study });
    moves.set(r.from_epd, list);
  }
  // La principal primero; a igualdad, como venían (estable).
  for (const list of moves.values()) list.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  const rep: Repertoire = { color, root, positions, moves };
  if (noteRows.length > 0) rep.notes = new Map(noteRows.map((n) => [n.epd, { text: n.comment, shapes: Array.isArray(n.shapes) ? n.shapes : [] }]));
  return rep;
}

function db() {
  if (!supabase) throw new Error(t('errores.sinSupabase'));
  return supabase;
}

const CHUNK = 500;

export async function saveRepertoire(name: string, rep: Repertoire): Promise<string> {
  const { data, error } = await db()
    .from('repertoires')
    .insert({ name, color: rep.color, root_epd: rep.root })
    .select('id')
    .single();
  if (error) throw error;
  const id = data.id as string;
  const rows = toRows(id, rep);
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { error: e } = await db().from('repertoire_moves').insert(rows.slice(i, i + CHUNK));
    if (e) {
      // Si falla a medias, no dejamos un repertorio incompleto.
      await db().from('repertoires').delete().eq('id', id);
      throw e;
    }
  }
  const noteRows = toNoteRows(id, rep.notes);
  for (let i = 0; i < noteRows.length; i += CHUNK) {
    const { error: e } = await db().from('position_notes').insert(noteRows.slice(i, i + CHUNK));
    if (e) {
      await db().from('repertoires').delete().eq('id', id);
      throw e;
    }
  }
  return id;
}

export async function listRepertoires(): Promise<RepertoireSummary[]> {
  return cached('list', fetchList, same, same);
}

async function fetchList(): Promise<RepertoireSummary[]> {
  const { data, error } = await db()
    .from('repertoires')
    .select('id, name, color, updated_at, repertoire_moves(count)')
    // Solo cuentan las jugadas del dueño: son las "jugadas" del repertorio;
    // las del rival son las respuestas a las que hay que estar preparado.
    .eq('repertoire_moves.ours', true)
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    color: r.color as Color,
    updatedAt: r.updated_at,
    moveCount: (r.repertoire_moves as unknown as { count: number }[])[0]?.count ?? 0,
  }));
}

// `notes` es opcional: una copia guardada antes de existir las notas sigue siendo válida.
interface StoredRep { name: string; color: Color; root: string; rows: Omit<MoveRow, 'repertoire_id'>[]; notes?: Omit<NoteRow, 'repertoire_id'>[] }

export async function loadRepertoire(id: string): Promise<{ name: string; repertoire: Repertoire }> {
  const r = await cached(`rep:${id}`, () => fetchRepRows(id), same, same, (c) => c.rows.length > 0);
  return { name: r.name, repertoire: fromRows(r.color, r.root, r.rows, r.notes) };
}

async function fetchRepRows(id: string): Promise<StoredRep> {
  const { data: rep, error } = await db().from('repertoires').select('name, color, root_epd').eq('id', id).single();
  if (error) throw error;
  const rows: Omit<MoveRow, 'repertoire_id'>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error: e } = await db()
      .from('repertoire_moves')
      .select('from_epd, uci, san, to_epd, ours, priority, important, no_study')
      .eq('repertoire_id', id)
      // Sin un orden fijo, Postgres puede repetir o saltarse filas entre páginas.
      .order('from_epd').order('uci')
      .range(from, from + 999);
    if (e) throw e;
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const notes: Omit<NoteRow, 'repertoire_id'>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error: e } = await db()
      .from('position_notes')
      .select('epd, comment, shapes')
      .eq('repertoire_id', id)
      .order('epd')
      .range(from, from + 999);
    if (e) throw e;
    notes.push(...((data ?? []) as Omit<NoteRow, 'repertoire_id'>[]));
    if (!data || data.length < 1000) break;
  }
  return { name: rep.name, color: rep.color as Color, root: rep.root_epd, rows, notes };
}

/** Guarda notas de posiciones; las posiciones que ya tienen nota no se tocan. */
export async function addNotes(repertoireId: string, notes: Map<string, PositionNote>) {
  const rows = toNoteRows(repertoireId, notes);
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { error } = await db()
      .from('position_notes')
      .upsert(rows.slice(i, i + CHUNK), { onConflict: 'repertoire_id,epd', ignoreDuplicates: true });
    if (error) throw error;
  }
}

/** Fila que guarda una nota (texto recortado). */
export function noteRowOf(repertoireId: string, epd: string, note: PositionNote, now = new Date()) {
  return { repertoire_id: repertoireId, epd, comment: note.text.trim(), shapes: note.shapes, updated_at: now.toISOString() };
}

/** Guarda la nota de una posición (pisa la que hubiera); una nota vacía borra la fila. */
export async function saveNote(repertoireId: string, epd: string, note: PositionNote) {
  if (isEmptyNote(note)) {
    const { error } = await db().from('position_notes').delete().eq('repertoire_id', repertoireId).eq('epd', epd);
    if (error) throw error;
    return;
  }
  const { error } = await db().from('position_notes').upsert(noteRowOf(repertoireId, epd, note), { onConflict: 'repertoire_id,epd' });
  if (error) throw error;
}

export async function renameRepertoire(id: string, name: string) {
  const { error } = await db().from('repertoires').update({ name }).eq('id', id);
  if (error) throw error;
}

/** Cambia nombre y color. Al cambiar el color se recalcula de quién es cada jugada. */
export async function updateRepertoire(id: string, changes: { name: string; color?: Color }) {
  if (changes.color) {
    const { error } = await db().rpc('set_repertoire_color', { rep: id, new_color: changes.color });
    if (error) throw error;
  }
  await renameRepertoire(id, changes.name);
}

export async function deleteRepertoire(id: string) {
  const { error } = await db().from('repertoires').delete().eq('id', id);
  if (error) throw error;
}

/**
 * Añade jugadas a un repertorio existente; las que ya estuvieran se ignoran.
 * Con `rep` (cómo está ahora), las nuevas van detrás de las que ya había en
 * cada posición, en el orden en que llegan. Si traen su orden (al deshacer un
 * borrado), se respeta.
 */
export async function addMoves(repertoireId: string, moves: RepMove[], rep?: Repertoire) {
  const next = new Map<string, number>();
  const priorityOf = (m: RepMove) => {
    if (m.priority !== undefined) return m.priority;
    if (!rep) return 0;
    const have = next.get(m.from) ?? Math.min(1, ...(rep.moves.get(m.from) ?? []).map((x) => x.priority ?? 0));
    next.set(m.from, have - 1);
    return have - 1;
  };
  const rows: MoveRow[] = moves.map((m) => ({
    repertoire_id: repertoireId, from_epd: m.from, uci: m.uci, san: m.san, to_epd: m.to, ours: m.ours, priority: priorityOf(m),
    important: !!m.important, no_study: !!m.noStudy,
  }));
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { error } = await db()
      .from('repertoire_moves')
      .upsert(rows.slice(i, i + CHUNK), { onConflict: 'repertoire_id,from_epd,uci', ignoreDuplicates: true });
    if (error) throw error;
  }
  // Marca el repertorio como modificado para la lista.
  await db().from('repertoires').update({ updated_at: new Date().toISOString() }).eq('id', repertoireId);
}

/**
 * Borra una jugada y lo que solo cuelga de ella (pruneFrom). Devuelve lo
 * borrado, con su orden, para poder deshacerlo con addMoves.
 */
export async function deleteFrom(repertoireId: string, rep: Repertoire, move: RepMove): Promise<RepMove[]> {
  const gone = pruneFrom(rep, move);
  // La jugada en sí (por posición de llegada: el enroque puede estar guardado como e1g1 y e1h1).
  const { error } = await db().from('repertoire_moves').delete()
    .eq('repertoire_id', repertoireId).eq('from_epd', move.from).eq('to_epd', move.to);
  if (error) throw error;
  // Y todo lo que sale de posiciones a las que ya no se llega.
  const froms = [...new Set(gone.filter((m) => m.from !== move.from || m.to !== move.to).map((m) => m.from))];
  for (let i = 0; i < froms.length; i += 100) {
    const { error: e } = await db().from('repertoire_moves').delete()
      .eq('repertoire_id', repertoireId).in('from_epd', froms.slice(i, i + 100));
    if (e) throw e;
  }
  await db().from('repertoires').update({ updated_at: new Date().toISOString() }).eq('id', repertoireId);
  return gone;
}

/** Marca o desmarca una jugada como ⭐ importante o sin estudiar (heredan hacia abajo). */
export async function markMove(repertoireId: string, move: RepMove, mark: { important?: boolean; noStudy?: boolean }) {
  const patch: Record<string, boolean> = {};
  if (mark.important !== undefined) patch.important = mark.important;
  if (mark.noStudy !== undefined) patch.no_study = mark.noStudy;
  const { error } = await db().from('repertoire_moves').update(patch)
    .eq('repertoire_id', repertoireId).eq('from_epd', move.from).eq('to_epd', move.to);
  if (error) throw error;
}

/** Esta jugada pasa a ser la principal de su posición. */
export async function promoteMove(repertoireId: string, rep: Repertoire, move: RepMove) {
  const { error } = await db().from('repertoire_moves').update({ priority: promotedPriority(rep, move) })
    .eq('repertoire_id', repertoireId).eq('from_epd', move.from).eq('to_epd', move.to);
  if (error) throw error;
}

/**
 * Guarda de golpe la nueva prioridad de muchas jugadas (ordenar por Lichess).
 * Sube la fila completa por trozos para no perder marcas ni hacer una petición por jugada.
 */
export async function reorderMoves(repertoireId: string, changed: RepMove[]) {
  const rows: MoveRow[] = changed.map((m) => ({
    repertoire_id: repertoireId, from_epd: m.from, uci: m.uci, san: m.san, to_epd: m.to, ours: m.ours,
    priority: m.priority ?? 0, important: !!m.important, no_study: !!m.noStudy,
  }));
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { error } = await db()
      .from('repertoire_moves')
      .upsert(rows.slice(i, i + CHUNK), { onConflict: 'repertoire_id,from_epd,uci' });
    if (error) throw error;
  }
  await db().from('repertoires').update({ updated_at: new Date().toISOString() }).eq('id', repertoireId);
}

/**
 * Tus tarjetas, una por jugada tuya y comunes a todos tus repertorios
 * (clave: cardKey(posición, posición a la que lleva la jugada)).
 */
export async function loadCards(): Promise<Map<string, CardRow>> {
  const cards = await cached('movecards', fetchCards, (m) => [...m.entries()], (a: [string, CardRow][]) => new Map(a));
  // Los repasos aún sin subir son más recientes que lo del servidor.
  return withQueued(cards);
}

async function fetchCards(): Promise<Map<string, CardRow>> {
  const out = new Map<string, CardRow>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db()
      .from('move_cards')
      .select('epd, to_epd, fsrs, due, successes, failures, streak, seen_at')
      .order('epd').order('to_epd')
      .range(from, from + 999);
    if (error) throw error;
    for (const r of data ?? []) {
      const fsrs = r.fsrs && Object.keys(r.fsrs).length ? (r.fsrs as CardRow['fsrs']) : null;
      if (onlySeen(fsrs, r)) continue; // vista con la flecha antes de que se guardara cuándo: sigue siendo nueva
      const { to_epd, seen_at, ...rest } = r;
      out.set(cardKey(r.epd, to_epd), { ...rest, to: to_epd, fsrs, seen: seen_at } as CardRow);
    }
    if (!data || data.length < 1000) break;
  }
  return out;
}

/**
 * Guarda el resultado de un repaso. Primero en el dispositivo (cola y copia de
 * las tarjetas) y después se sube; sin conexión, se sube cuando vuelva.
 */
export async function saveReview(repertoireId: string, card: CardRow, review: {
  correct: boolean; source: 'learn' | 'review' | 'game'; responseMs: number;
  /** Lo que jugaste (SAN), si fallaste */
  played?: string;
  /** false = solo se programó (vista con la flecha), sin entrada en el historial */
  log?: boolean;
  /** Cuándo fue (una partida: su fecha); por defecto, ahora */
  at?: Date;
  /** Id fijo del repaso (p. ej. derivado de la partida), para no repetirlo al reimportar */
  id?: string;
}) {
  await enqueue({
    repertoireId, card, reviewedAt: (review.at ?? new Date()).toISOString(),
    log: review.log === false ? null : {
      id: review.id ?? crypto.randomUUID(), grade: review.correct ? 'good' : 'again',
      source: review.source, responseMs: Math.round(review.responseMs), played: review.played ?? null,
    },
  });
  const local = await getLocal<[string, CardRow][]>('movecards').catch(() => undefined);
  const m = new Map(local ?? []);
  m.set(cardKey(card.epd, card.to), card);
  putLocal('movecards', [...m.entries()]).catch(() => {});
  void flushReviews();
}

const DEVICE_KEY = 'tabiya-dispositivo';
function deviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) { id = crypto.randomUUID(); localStorage.setItem(DEVICE_KEY, id); }
    return id;
  } catch { return null; }
}

let flushing: Promise<void> | null = null;
/**
 * Sube los repasos pendientes, en orden. Se para al primer error de red (se
 * reintenta luego). Un error que no es de red (p. ej. el repertorio ya no
 * existe) descarta ese repaso para no bloquear la cola.
 */
export function flushReviews(): Promise<void> {
  if (!supabase || !localUser() || navigator.onLine === false) return Promise.resolve();
  flushing ??= (async () => {
    try {
      for (const q of await queued()) {
        const { error } = q.card.to ? await db().rpc('save_move_review', {
          p_epd: q.card.epd, p_to: q.card.to, p_fsrs: q.card.fsrs ?? {}, p_due: q.card.due,
          p_successes: q.card.successes, p_failures: q.card.failures, p_streak: q.card.streak,
          p_reviewed_at: q.reviewedAt, rep: q.repertoireId,
          p_log_id: q.log?.id ?? null, p_grade: q.log?.grade ?? null, p_source: q.log?.source ?? null,
          p_response_ms: q.log?.responseMs ?? null, p_device: q.log ? deviceId() : null, p_played: q.log?.played ?? null,
          p_seen_at: q.card.seen ?? null,
        }) : await db().rpc('save_review', { // repaso en cola de antes del cambio: a la tabla antigua
          rep: q.repertoireId, p_epd: q.card.epd, p_fsrs: q.card.fsrs ?? {}, p_due: q.card.due,
          p_successes: q.card.successes, p_failures: q.card.failures, p_streak: q.card.streak,
          p_reviewed_at: q.reviewedAt,
          p_log_id: q.log?.id ?? null, p_grade: q.log?.grade ?? null, p_source: q.log?.source ?? null,
          p_response_ms: q.log?.responseMs ?? null, p_device: q.log ? deviceId() : null,
        });
        if (error) {
          if (isNetworkError(error)) return;
          console.error('Repaso descartado al subirlo:', error.message);
        }
        await dequeue(q.seq!);
      }
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

/** Progreso de cada repertorio, para la lista: por repasar ya, aprendidas y aprendiendo (por jugadas tuyas). */
/** `studiedAt`: la última vez que lo estudiaste (ISO), si alguna vez. */
export interface Progress { due: number; learned: number; learning: number; studiedAt?: string }

/**
 * Lo calcula el servidor (rep_progress): así no hay que descargar todos los
 * repertorios para la lista. Es aproximado: no aplica la profundidad máxima.
 * Sin conexión, la última copia.
 */
export async function loadProgress(): Promise<Map<string, Progress>> {
  return cached('progress', fetchProgress, (m) => [...m.entries()], (a: [string, Progress][]) => new Map(a));
}

async function fetchProgress(): Promise<Map<string, Progress>> {
  if (navigator.onLine === false) throw new Error('Failed to fetch');
  const [{ data, error }, activity] = await Promise.all([
    db().rpc('rep_progress', { p_now: new Date().toISOString() }),
    db().from('rep_activity').select('repertoire_id, studied_at'),
  ]);
  if (error) throw error;
  const studied = new Map((activity.data ?? []).map((a: { repertoire_id: string; studied_at: string }) => [a.repertoire_id, a.studied_at]));
  const out = new Map<string, Progress>();
  for (const r of (data ?? []) as { repertoire_id: string; due: number; learned: number; learning: number }[]) {
    out.set(r.repertoire_id, { due: r.due, learned: r.learned, learning: r.learning, studiedAt: studied.get(r.repertoire_id) });
  }
  return out;
}

/**
 * Con qué jugaste cuando fallaste una jugada tuya: en el estudio (desde que se
 * guarda, nov. 2026) y en tus partidas (donde te saliste del libro, calculado en el
 * servidor con tu libro de hoy). De más a menos veces. Sin conexión, nada.
 */
export async function failedWith(epd: string, to: string): Promise<{ san: string; count: number }[]> {
  try {
    const [study, games] = await Promise.all([
      db().from('review_log').select('played').eq('epd', epd).eq('to_epd', to).eq('grade', 'again').not('played', 'is', null).limit(500),
      db().rpc('game_exits', { p_epd: epd }),
    ]);
    const n = new Map<string, number>();
    const exits = ((games.data ?? []) as { kind: string; played: string | null }[]).filter((x) => x.kind === 'mine');
    for (const r of [...(study.data ?? []), ...exits] as { played: string | null }[]) {
      if (r.played) n.set(r.played, (n.get(r.played) ?? 0) + 1);
    }
    return [...n].map(([san, count]) => ({ san, count })).sort((a, b) => b.count - a.count);
  } catch {
    return [];
  }
}

/** Sin repetir (por id) y por nombre: los repertorios candidatos de una posición. */
export function dedupeRepertoires(list: { id: string; name: string }[]): { id: string; name: string }[] {
  const byId = new Map<string, { id: string; name: string }>();
  for (const r of list) if (!byId.has(r.id)) byId.set(r.id, { id: r.id, name: r.name });
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'es') || (a.id < b.id ? -1 : 1));
}

/**
 * Tus repertorios de ese color que contienen esa posición (como origen o destino de alguna jugada),
 * para saber a cuál abrir desde una partida o una estadística. Sin conexión o si falla, [].
 */
export async function repertoiresAt(epd: string, color: Color): Promise<{ id: string; name: string }[]> {
  try {
    if (navigator.onLine === false) return [];
    const { data, error } = await db().from('repertoire_moves')
      .select('repertoire_id, repertoires!inner(name, color)')
      .or(`from_epd.eq."${epd}",to_epd.eq."${epd}"`).eq('repertoires.color', color).limit(500);
    if (error) throw error;
    return dedupeRepertoires(((data ?? []) as unknown as { repertoire_id: string; repertoires: { name: string } }[])
      .map((r) => ({ id: r.repertoire_id, name: r.repertoires.name })));
  } catch {
    return [];
  }
}

export async function bookMovesAt(epd: string, color: Color): Promise<{ san: string; repertoireId: string; name: string }[]> {
  try {
    const { data, error } = await db().from('repertoire_moves')
      .select('san, repertoire_id, repertoires!inner(name, color)')
      .eq('from_epd', epd).eq('repertoires.color', color).limit(200);
    if (error) throw error;
    return ((data ?? []) as unknown as { san: string; repertoire_id: string; repertoires: { name: string } }[])
      .map((r) => ({ san: r.san, repertoireId: r.repertoire_id, name: r.repertoires.name }));
  } catch {
    return [];
  }
}
