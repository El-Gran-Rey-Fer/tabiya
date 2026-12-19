import { t } from '../i18n';
// Copia en el dispositivo (IndexedDB) para usar la app sin conexión.
// - Cada vez que se lee algo de Supabase, se guarda aquí; sin conexión se usa esto.
// - Los repasos se guardan aquí primero, en una cola, y se suben en orden
//   cuando hay conexión. Cada repaso lleva su id, así que reintentar no duplica.
// Todo va separado por usuario, por si en el mismo dispositivo entran varios.

import { openDB, type IDBPDatabase } from 'idb';
import type { CardRow } from './srs';

export interface QueuedReview {
  seq?: number;
  uid: string;
  repertoireId: string;
  card: CardRow;
  reviewedAt: string;
  /** null = solo programar (vista con la flecha), sin entrada en el historial */
  log: { id: string; grade: 'good' | 'again'; source: 'learn' | 'review' | 'game'; responseMs: number; played?: string | null; gameSpeed?: string | null } | null;
}

let dbp: Promise<IDBPDatabase> | null = null;
function idb() {
  dbp ??= openDB('tabiya', 1, {
    upgrade(db) {
      db.createObjectStore('kv');
      db.createObjectStore('queue', { keyPath: 'seq', autoIncrement: true });
    },
  });
  return dbp;
}

/** Usuario actual (lo fija useSession); las claves se separan por usuario. */
let uid: string | null = null;
export const setLocalUser = (id: string | null) => { uid = id; };
export const localUser = () => uid;

const key = (k: string) => `${uid ?? 'anon'}:${k}`;

export async function getLocal<T>(k: string): Promise<T | undefined> {
  return (await idb()).get('kv', key(k)) as Promise<T | undefined>;
}
export async function putLocal(k: string, value: unknown) {
  await (await idb()).put('kv', value, key(k));
}

// --- Cola de repasos -------------------------------------------------------

const events = new EventTarget();
/** Avisa cuando cambia la cola (para el indicador "N por subir"). */
export function onQueueChange(fn: () => void) {
  events.addEventListener('change', fn);
  return () => events.removeEventListener('change', fn);
}
const changed = () => events.dispatchEvent(new Event('change'));

export async function enqueue(item: Omit<QueuedReview, 'seq' | 'uid'>) {
  if (!uid) throw new Error(t('errores.sinUsuario'));
  await (await idb()).add('queue', { ...item, uid });
  changed();
}

/** Repasos pendientes de subir del usuario actual, en orden. */
export async function queued(): Promise<QueuedReview[]> {
  const all = (await (await idb()).getAll('queue')) as QueuedReview[];
  return all.filter((q) => q.uid === uid).sort((a, b) => a.seq! - b.seq!);
}

export async function dequeue(seq: number) {
  await (await idb()).delete('queue', seq);
  changed();
}

/** Encima de tus tarjetas, los repasos aún sin subir (son más recientes). */
export async function withQueued(cards: Map<string, CardRow>) {
  const out = new Map(cards);
  for (const q of await queued()) {
    // Repasos de antes de que las tarjetas fueran por jugada: no tienen jugada.
    if (!q.card.to) continue;
    // Una vista con la flecha que quedó en cola de antes (sin fecha de vista) no cuenta.
    if (!q.card.fsrs && !q.card.successes && !q.card.failures && !q.card.seen) continue;
    out.set(`${q.card.epd}|${q.card.to}`, q.card);
  }
  return out;
}

/** ¿El error es por no tener conexión (y no un fallo de verdad)? */
export function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  return /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(msg);
}
