// La sesión corta del Inicio: las posiciones de hoy las elige el servidor (today_session); aquí se resta lo ya
// hecho y se reparten por repertorio para estudiarlas.
import { t } from '../i18n';
import type { PracticeItem } from '../components/Today';
import { normLeaks, type Leak } from './estadisticasApi';
import { flushReviews } from './store';
import { supabase } from './supabase';

export const SESSION_SIZE = 20;
/** Lo que se espera al servidor antes de seguir con la copia del dispositivo. */
const WAIT_MS = 8000;
const KINDS = ['fail', 'frequent', 'pending'] as const;
export type SessionKind = (typeof KINDS)[number];
export interface SessionItem { epd: string; kind: SessionKind; reps: string[] }
export interface Session {
  /** Posiciones ya repasadas hoy estudiando */
  done: number;
  /** Hay fugas en tus partidas, acertadas o no */
  hasLeaks: boolean;
  items: SessionItem[];
  urgent: Leak[];
}

export function normSession(v: unknown): Session {
  const d = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const items = Array.isArray(d.items) ? (d.items as Partial<SessionItem>[]) : [];
  return {
    done: typeof d.done === 'number' ? d.done : 0,
    hasLeaks: d.has_leaks === true,
    items: items.flatMap((i) => (i.epd && i.kind && KINDS.includes(i.kind) && Array.isArray(i.reps) ? [{ epd: i.epd, kind: i.kind, reps: i.reps }] : [])),
    urgent: normLeaks({ mine: d.urgent }).mine,
  };
}

/**
 * Qué enseña la tarjeta: 'go' con lo que falta hasta 20; 'done' si ya van 20 (items: otra tanda);
 * 'upToDate' si no queda nada pendiente.
 */
export function planToday(s: Pick<Session, 'done' | 'items'>): { state: 'go' | 'done' | 'upToDate'; items: SessionItem[] } {
  if (!s.items.length) return { state: 'upToDate', items: [] };
  const left = SESSION_SIZE - s.done;
  return left > 0 ? { state: 'go', items: s.items.slice(0, left) } : { state: 'done', items: s.items.slice(0, SESSION_SIZE) };
}

/** Cuántas hay de cada tipo, en orden y sin los que no tienen ninguna. */
export function sessionKinds(items: SessionItem[]): [SessionKind, number][] {
  return KINDS.map((k): [SessionKind, number] => [k, items.filter((i) => i.kind === k).length]).filter(([, n]) => n > 0);
}

/**
 * Las posiciones repartidas por repertorio, primero el de la que más prioridad tiene. Una posición que está en
 * varios se pide en uno solo: en uno que ya esté en la sesión, si lo hay.
 */
export function sessionQueue(items: SessionItem[], names: Map<string, string>): PracticeItem[] {
  const queue = new Map<string, PracticeItem & { ask: string[] }>();
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.epd)) continue;
    const known = item.reps.filter((id) => names.has(id));
    const id = known.find((r) => queue.has(r)) ?? known[0];
    if (id === undefined) continue; // repertorio que este dispositivo aún no conoce
    seen.add(item.epd);
    if (!queue.has(id)) queue.set(id, { id, name: names.get(id)!, ask: [] });
    queue.get(id)!.ask.push(item.epd);
  }
  return [...queue.values()];
}

/** La sesión de hoy, con lo último repasado ya subido. Sin conexión o si tarda demasiado, falla. */
export async function loadSession(now = new Date()): Promise<Session> {
  if (!supabase) throw new Error(t('errores.sinSupabase'));
  if (navigator.onLine === false) throw new Error('Failed to fetch');
  const db = supabase;
  const request = async () => {
    // Dos veces: una subida ya en marcha puede no llevar el último repaso.
    await flushReviews();
    await flushReviews();
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const { data, error } = await db.rpc('today_session', { p_day_start: dayStart.toISOString(), p_now: now.toISOString(), p_limit: SESSION_SIZE });
    if (error) throw error;
    return normSession(data);
  };
  let timer = 0;
  const timeout = new Promise<never>((_, fail) => { timer = window.setTimeout(() => fail(new Error('Failed to fetch')), WAIT_MS); });
  return Promise.race([request(), timeout]).finally(() => clearTimeout(timer));
}
