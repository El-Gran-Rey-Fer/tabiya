// Datos del explorador de aperturas de Lichess: qué juegan los rivales en cada
// posición. Lo pide la base de datos (explorer_fetch) y lo guarda en una caché
// común; aquí se lee esa caché, se piden poco a poco las posiciones que falten
// y se guarda una copia en el dispositivo. Es un extra: si no hay datos, todo
// funciona igual que sin ellos.

import { supabase } from './supabase';
import { getLocal, isNetworkError, putLocal } from './local';
import type { RepMove, Repertoire } from './repertoire';

export interface ExplorerMove { uci: string; san: string; n: number }
export interface ExplorerData { total: number; moves: ExplorerMove[] }

/**
 * Los rivales de Lichess que cuentan: todos los niveles y todos los ritmos. Un solo nivel para
 * todo el mundo, para no duplicar los mismos datos por cada combinación que se pudiera elegir.
 */
export interface ExplorerLevel { ratings: number[]; speeds: string[] }
export const ALL_RATINGS = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500];
export const ALL_SPEEDS = ['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence'];
export const DEFAULT_LEVEL: ExplorerLevel = { ratings: ALL_RATINGS, speeds: ALL_SPEEDS };

export const bucketOf = (l: ExplorerLevel) => `${[...l.ratings].sort((a, b) => a - b).join(',')}|${[...l.speeds].sort().join(',')}`;

/** Una jugada del rival por debajo de este porcentaje no cuenta como hueco. */
export const GAP_MIN_SHARE = 0.05;
/** Con menos partidas que esto, los porcentajes no dicen nada. */
export const MIN_GAMES = 20;

/** Posiciones del repertorio en las que mueve el rival: las que interesa conocer. */
export function rivalPositions(rep: Repertoire): string[] {
  const rival = rep.color === 'white' ? 'b' : 'w';
  return [...rep.positions.keys()].filter((epd) => epd.split(' ')[1] === rival);
}

const memory = new Map<string, ExplorerData>(); // clave: bucket + epd
const k = (bucket: string, epd: string) => `${bucket} ${epd}`;

/** Lo que ya hay (en el dispositivo o en la caché común) para estas posiciones. */
export async function loadCached(epds: string[]): Promise<Map<string, ExplorerData>> {
  const bucket = bucketOf(DEFAULT_LEVEL);
  const out = new Map<string, ExplorerData>();
  const local = (await getLocal<[string, ExplorerData][]>(`explorer:${bucket}`).catch(() => undefined)) ?? [];
  for (const [epd, d] of local) memory.set(k(bucket, epd), d);
  const missing: string[] = [];
  for (const epd of epds) {
    const d = memory.get(k(bucket, epd));
    if (d) out.set(epd, d);
    else missing.push(epd);
  }
  if (supabase && missing.length && navigator.onLine !== false) {
    try {
      for (let i = 0; i < missing.length; i += 150) {
        const { data, error } = await supabase.from('explorer_cache').select('epd, data')
          .eq('bucket', bucket).in('epd', missing.slice(i, i + 150));
        if (error) throw error;
        for (const r of (data ?? []) as { epd: string; data: ExplorerData }[]) {
          memory.set(k(bucket, r.epd), r.data);
          out.set(r.epd, r.data);
        }
      }
      saveLocal(bucket);
    } catch (e) {
      if (!isNetworkError(e)) console.warn('Explorador: no se pudo leer la caché', e);
    }
  }
  return out;
}

function saveLocal(bucket: string) {
  const prefix = `${bucket} `;
  const entries: [string, ExplorerData][] = [];
  for (const [key, d] of memory) if (key.startsWith(prefix)) entries.push([key.slice(prefix.length), d]);
  putLocal(`explorer:${bucket}`, entries).catch(() => {});
}

export type FetchStop = 'hecho' | 'sin_token' | 'lichess' | 'sin_conexion' | 'cancelado';

/**
 * Pide a Lichess, de una en una, las posiciones que faltan (Lichess pide no hacer
 * peticiones en paralelo). Si Lichess dice "más despacio", espera un minuto.
 * Se para con `signal` (p. ej. al salir del repertorio).
 */
export async function fetchMissing(epds: string[], onData: (epd: string, d: ExplorerData) => void, signal: AbortSignal): Promise<FetchStop> {
  if (!supabase) return 'sin_conexion';
  const bucket = bucketOf(DEFAULT_LEVEL);
  let sinceSave = 0;
  for (const epd of epds) {
    if (signal.aborted) return 'cancelado';
    if (memory.has(k(bucket, epd))) continue;
    if (navigator.onLine === false) return 'sin_conexion';
    for (;;) {
      const { data, error } = await supabase.rpc('explorer_fetch', { p_epd: epd, p_ratings: DEFAULT_LEVEL.ratings, p_speeds: DEFAULT_LEVEL.speeds });
      if (error) return isNetworkError(error) ? 'sin_conexion' : 'lichess';
      const res = data as ExplorerData & { error?: string };
      if (res.error === 'rate') {
        await wait(60_000, signal);
        if (signal.aborted) return 'cancelado';
        continue;
      }
      if (res.error === 'sin_token') return 'sin_token';
      if (res.error) return 'lichess';
      memory.set(k(bucket, epd), res);
      onData(epd, res);
      if (++sinceSave >= 25) { saveLocal(bucket); sinceSave = 0; }
      break;
    }
  }
  saveLocal(bucket);
  return 'hecho';
}

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  const t = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
});

/** Porcentaje de una jugada del rival en una posición (por su SAN), o undefined sin datos suficientes. */
export function shareOf(d: ExplorerData | undefined, san: string): number | undefined {
  if (!d || d.total < MIN_GAMES) return undefined;
  const m = d.moves.find((x) => x.san === san);
  return m ? m.n / d.total : 0;
}

/** Jugadas del rival que se juegan a menudo y tu libro no tiene, de más a menos frecuentes. */
export function gapsAt(d: ExplorerData | undefined, bookSans: string[]): ExplorerMove[] {
  if (!d || d.total < MIN_GAMES) return [];
  const have = new Set(bookSans);
  return d.moves.filter((m) => !have.has(m.san) && m.n / d.total >= GAP_MIN_SHARE).sort((a, b) => b.n - a.n);
}

/**
 * Reordena las respuestas del rival según Lichess: la más jugada pasa a ser la
 * principal. Devuelve solo las jugadas cuya prioridad cambia, ya con la nueva.
 * Solo toca posiciones del rival con datos suficientes y al menos 2 jugadas del
 * libro; las jugadas se emparejan por SAN (el enroque puede estar guardado de
 * dos formas). Las que Lichess no muestra van al final y los empates conservan
 * el orden actual. Si el orden ya era ese, no devuelve nada de esa posición.
 */
export function lichessOrder(rep: Repertoire, data: Map<string, ExplorerData>): RepMove[] {
  const changed: RepMove[] = [];
  for (const epd of rivalPositions(rep)) {
    const d = data.get(epd);
    const list = rep.moves.get(epd) ?? [];
    if (!d || d.total < MIN_GAMES || list.length < 2) continue;
    const nOf = (m: RepMove) => d.moves.find((x) => x.san === m.san)?.n ?? 0;
    const sorted = list.map((m, i) => ({ m, i, n: nOf(m) })).sort((a, b) => b.n - a.n || a.i - b.i);
    if (sorted.every((x, i) => x.i === i)) continue;
    sorted.forEach((x, i) => {
      const priority = list.length - i;
      if ((x.m.priority ?? 0) !== priority) changed.push({ ...x.m, priority });
    });
  }
  return changed;
}
