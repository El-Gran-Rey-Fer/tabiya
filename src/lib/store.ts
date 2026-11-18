// Guardado de repertorios en Supabase.
// La seguridad la pone la base de datos (RLS): aquí no se filtra por usuario,
// cada consulta devuelve solo lo que el usuario actual puede ver.

import { supabase } from './supabase';
import type { Color, RepMove, Repertoire } from './repertoire';
import type { CardRow } from './srs';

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
    list.push({ from: r.from_epd, to: r.to_epd, san: r.san, uci: r.uci, ours: r.ours });
    moves.set(r.from_epd, list);
  }
  return { color, root, positions, moves };
}

function db() {
  if (!supabase) throw new Error('Supabase no está configurado');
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

export async function loadRepertoire(id: string): Promise<{ name: string; repertoire: Repertoire }> {
  const { data: rep, error } = await db().from('repertoires').select('name, color, root_epd').eq('id', id).single();
  if (error) throw error;
  const rows: Omit<MoveRow, 'repertoire_id'>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error: e } = await db()
      .from('repertoire_moves')
      .select('from_epd, uci, san, to_epd, ours')
      .eq('repertoire_id', id)
      .range(from, from + 999);
    if (e) throw e;
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return { name: rep.name, repertoire: fromRows(rep.color as Color, rep.root_epd, rows) };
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
  const out = new Map<string, CardRow>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db()
      .from('cards')
      .select('epd, fsrs, due, successes, failures, streak')
      .eq('repertoire_id', repertoireId)
      .range(from, from + 999);
    if (error) throw error;
    for (const r of data ?? []) {
      const fsrs = r.fsrs && Object.keys(r.fsrs).length ? (r.fsrs as CardRow['fsrs']) : null;
      out.set(r.epd, { ...r, fsrs } as CardRow);
    }
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Guarda el resultado de un repaso: la tarjeta y una línea en el historial. */
export async function saveReview(repertoireId: string, card: CardRow, review: {
  correct: boolean; source: 'learn' | 'review'; responseMs: number;
  /** false = solo se programó (vista con la flecha), sin entrada en el historial */
  log?: boolean;
}) {
  const { error } = await db().from('cards').upsert({
    repertoire_id: repertoireId, epd: card.epd, fsrs: card.fsrs ?? {}, due: card.due,
    successes: card.successes, failures: card.failures, streak: card.streak,
  }, { onConflict: 'user_id,repertoire_id,epd' });
  if (error) throw error;
  if (review.log === false) return;
  const { error: e } = await db().from('review_log').insert({
    repertoire_id: repertoireId, epd: card.epd, grade: review.correct ? 'good' : 'again',
    source: review.source, response_ms: Math.round(review.responseMs),
  });
  if (e) throw e;
}

/**
 * Posiciones que tocan ya, por repertorio (para la lista). Es aproximado: no
 * aplica la profundidad máxima ni mira si la posición sigue en el libro.
 */
export async function loadDueCounts(): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from('cards').select('repertoire_id')
      .lte('due', new Date().toISOString()).range(from, from + 999);
    if (error) throw error;
    for (const r of data ?? []) out.set(r.repertoire_id, (out.get(r.repertoire_id) ?? 0) + 1);
    if (!data || data.length < 1000) break;
  }
  return out;
}
