import { t } from '../i18n';
// Guardado de repertorios en Supabase.
// La seguridad la pone la base de datos (RLS): aquí no se filtra por usuario,
// cada consulta devuelve solo lo que el usuario actual puede ver.

import { supabase } from './supabase';
import type { Color, RepMove, Repertoire } from './repertoire';
import { isDue, isLearned, isNew, type CardRow } from './srs';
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
export const onlySeen = (fsrs: unknown, r: { successes: number; failures: number }) => !fsrs && !r.successes && !r.failures;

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
}

/** Un EPD no lleva contadores de jugadas; para pintar el tablero bastan unos cualquiera. */
export const epdToFen = (epd: string) => `${epd} 0 1`;

export function toRows(repertoireId: string, rep: Repertoire): MoveRow[] {
  const rows: MoveRow[] = [];
  for (const list of rep.moves.values())
    for (const m of list)
      rows.push({ repertoire_id: repertoireId, from_epd: m.from, uci: m.uci, san: m.san, to_epd: m.to, ours: m.ours });
  return rows;
}

export function fromRows(color: Color, root: string, rows: Omit<MoveRow, 'repertoire_id'>[]): Repertoire {
  const positions = new Map<string, string>([[root, epdToFen(root)]]);
  const moves = new Map<string, RepMove[]>();
  for (const r of rows) {
    if (!positions.has(r.from_epd)) positions.set(r.from_epd, epdToFen(r.from_epd));
    if (!positions.has(r.to_epd)) positions.set(r.to_epd, epdToFen(r.to_epd));
    const list = moves.get(r.from_epd) ?? [];
    // El enroque puede venir guardado como e1g1 o e1h1: es la misma jugada si llega a la misma posición.
    if (list.some((m) => m.to === r.to_epd)) continue;
    list.push({ from: r.from_epd, to: r.to_epd, san: r.san, uci: r.uci, ours: r.ours });
    moves.set(r.from_epd, list);
  }
  return { color, root, positions, moves };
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

interface StoredRep { name: string; color: Color; root: string; rows: Omit<MoveRow, 'repertoire_id'>[] }

export async function loadRepertoire(id: string): Promise<{ name: string; repertoire: Repertoire }> {
  const r = await cached(`rep:${id}`, () => fetchRepRows(id), same, same, (c) => c.rows.length > 0);
  return { name: r.name, repertoire: fromRows(r.color, r.root, r.rows) };
}

async function fetchRepRows(id: string): Promise<StoredRep> {
  const { data: rep, error } = await db().from('repertoires').select('name, color, root_epd').eq('id', id).single();
  if (error) throw error;
  const rows: Omit<MoveRow, 'repertoire_id'>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error: e } = await db()
      .from('repertoire_moves')
      .select('from_epd, uci, san, to_epd, ours')
      .eq('repertoire_id', id)
      // Sin un orden fijo, Postgres puede repetir o saltarse filas entre páginas.
      .order('from_epd').order('uci')
      .range(from, from + 999);
    if (e) throw e;
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return { name: rep.name, color: rep.color as Color, root: rep.root_epd, rows };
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

/** Añade jugadas a un repertorio existente; las que ya estuvieran se ignoran. */
export async function addMoves(repertoireId: string, moves: RepMove[]) {
  const rows: MoveRow[] = moves.map((m) => ({
    repertoire_id: repertoireId, from_epd: m.from, uci: m.uci, san: m.san, to_epd: m.to, ours: m.ours,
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

/** Tarjetas del usuario actual en un repertorio (la RLS solo devuelve las suyas). */
export async function loadCards(repertoireId: string): Promise<Map<string, CardRow>> {
  const cards = await cached(`cards:${repertoireId}`, () => fetchCards(repertoireId),
    (m) => [...m.entries()], (a: [string, CardRow][]) => new Map(a));
  // Los repasos aún sin subir son más recientes que lo del servidor.
  return withQueued(repertoireId, cards);
}

async function fetchCards(repertoireId: string): Promise<Map<string, CardRow>> {
  const out = new Map<string, CardRow>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db()
      .from('cards')
      .select('epd, fsrs, due, successes, failures, streak')
      .eq('repertoire_id', repertoireId)
      .order('epd')
      .range(from, from + 999);
    if (error) throw error;
    for (const r of data ?? []) {
      const fsrs = r.fsrs && Object.keys(r.fsrs).length ? (r.fsrs as CardRow['fsrs']) : null;
      if (onlySeen(fsrs, r)) continue; // vista con la flecha y nunca probada: sigue siendo nueva
      out.set(r.epd, { ...r, fsrs } as CardRow);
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
      source: review.source, responseMs: Math.round(review.responseMs),
    },
  });
  const local = await getLocal<[string, CardRow][]>(`cards:${repertoireId}`).catch(() => undefined);
  const m = new Map(local ?? []);
  m.set(card.epd, card);
  putLocal(`cards:${repertoireId}`, [...m.entries()]).catch(() => {});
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
        const { error } = await db().rpc('save_review', {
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

/** Progreso de cada repertorio, para la lista: por repasar ya, aprendidas y aprendiendo. */
export interface Progress { due: number; learned: number; learning: number }

function tallyCards(cards: Iterable<CardRow>, now: Date): Progress {
  const p = { due: 0, learned: 0, learning: 0 };
  for (const c of cards) {
    if (isNew(c)) continue;
    if (isDue(c, now)) p.due++;
    if (isLearned(c)) p.learned++;
    else p.learning++;
  }
  return p;
}

/**
 * Es aproximado: cuenta las tarjetas que tienes, sin aplicar la profundidad
 * máxima ni mirar si la posición sigue en el libro.
 */
export async function loadProgress(): Promise<Map<string, Progress>> {
  const now = new Date();
  try {
    if (navigator.onLine === false) throw new Error('Failed to fetch');
    const byRep = new Map<string, CardRow[]>();
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db().from('cards').select('repertoire_id, epd, fsrs, due, successes, failures, streak')
        .order('repertoire_id').order('epd').range(from, from + 999);
      if (error) throw error;
      for (const r of data ?? []) {
        const fsrs = r.fsrs && Object.keys(r.fsrs).length ? (r.fsrs as CardRow['fsrs']) : null;
        if (onlySeen(fsrs, r)) continue;
        const list = byRep.get(r.repertoire_id) ?? [];
        list.push({ ...r, fsrs } as CardRow);
        byRep.set(r.repertoire_id, list);
      }
      if (!data || data.length < 1000) break;
    }
    // Los repasos aún sin subir cuentan ya.
    const out = new Map<string, Progress>();
    for (const [id, list] of byRep) out.set(id, tallyCards((await withQueued(id, new Map(list.map((c) => [c.epd, c])))).values(), now));
    return out;
  } catch (e) {
    if (!isNetworkError(e)) throw e;
    // Sin conexión: con las copias del dispositivo.
    const out = new Map<string, Progress>();
    for (const r of (await getLocal<RepertoireSummary[]>('list')) ?? []) {
      const cards = await loadCards(r.id).catch(() => new Map<string, CardRow>());
      out.set(r.id, tallyCards(cards.values(), now));
    }
    return out;
  }
}
