// Datos del explorador de aperturas de Lichess: qué juegan los rivales en cada
// posición. Lo pide la base de datos (explorer_fetch) y lo guarda en una caché
// común; aquí se lee esa caché, se piden poco a poco las posiciones que falten
// y se guarda una copia en el dispositivo. Es un extra: si no hay datos, todo
// funciona igual que sin ellos.

import { supabase } from './supabase';
import { getLocal, isNetworkError, putLocal } from './local';
import type { Repertoire } from './repertoire';
import { useSyncExternalStore } from 'react';
import { onSettingsPulled, readSetting, saveSetting } from './settingsSync';

export interface ExplorerMove { uci: string; san: string; n: number }
export interface ExplorerData { total: number; moves: ExplorerMove[] }

/** Nivel y ritmos de los rivales. Sin filtro elegido: todos (se podrá elegir en Ajustes). */
export interface ExplorerLevel { ratings: number[]; speeds: string[] }
export const ALL_RATINGS = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500];
export const ALL_SPEEDS = ['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence'];
export const DEFAULT_LEVEL: ExplorerLevel = { ratings: ALL_RATINGS, speeds: ALL_SPEEDS };
/** Hasta dónde llega cada tramo de Elo de Lichess (2200 = 2200-2499); el último, sin límite. */
export const RATING_TOPS = [1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500, 3200];

// Nivel y ritmos elegidos en Ajustes (en este dispositivo). Sin elegir: todos.
const levelListeners = new Set<() => void>();
function readLevel(): ExplorerLevel {
  try {
    const v = JSON.parse(readSetting('tabiya-nivel-lichess') ?? 'null') as ExplorerLevel | null;
    const ratings = v?.ratings?.filter((r) => ALL_RATINGS.includes(r)) ?? [];
    const speeds = v?.speeds?.filter((s) => ALL_SPEEDS.includes(s)) ?? [];
    return ratings.length && speeds.length ? { ratings, speeds } : DEFAULT_LEVEL;
  } catch { return DEFAULT_LEVEL; }
}
let level = readLevel();
if (typeof window !== 'undefined') onSettingsPulled(() => { level = readLevel(); levelListeners.forEach((fn) => fn()); });
/** El nivel de los rivales que cuenta: el elegido en Ajustes. */
export const currentLevel = () => level;
export function setLevel(l: ExplorerLevel) {
  if (!l.ratings.length || !l.speeds.length) return; // hace falta al menos un tramo y un ritmo
  level = { ratings: [...l.ratings].sort((a, b) => a - b), speeds: ALL_SPEEDS.filter((s) => l.speeds.includes(s)) };
  saveSetting('tabiya-nivel-lichess', JSON.stringify(level));
  levelListeners.forEach((fn) => fn());
}
export function useLichessLevel(): [ExplorerLevel, (l: ExplorerLevel) => void] {
  const l = useSyncExternalStore((fn) => { levelListeners.add(fn); return () => levelListeners.delete(fn); }, () => level);
  return [l, setLevel];
}

/** "1800-2500, rápidas y clásicas": el nivel de los rivales, para decirlo en pantalla. */
export function levelLabel(l: ExplorerLevel, t: (k: string, o?: Record<string, unknown>) => string): string {
  if (l.ratings.length === ALL_RATINGS.length && l.speeds.length === ALL_SPEEDS.length) return t('lichess.todos');
  const r = [...l.ratings].sort((a, b) => a - b);
  // Cada nivel de Lichess va hasta el siguiente (2200 = 2200-2499).
  const next = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500, 3200];
  const top = next[next.indexOf(r[r.length - 1]) + 1] ?? 3200;
  const speeds = l.speeds.map((s) => t(`ritmo.${s}`).toLowerCase());
  const ritmos = l.speeds.length === ALL_SPEEDS.length ? t('lichess.todosRitmos')
    : speeds.length > 1 ? `${speeds.slice(0, -1).join(', ')}${t('lichess.y')}${speeds[speeds.length - 1]}` : speeds[0];
  if (l.ratings.length === ALL_RATINGS.length) return t('lichess.nivelTodos', { ritmos });
  if (top === 3200) return t('lichess.nivelDesde', { desde: r[0], ritmos });
  return t('lichess.nivel', { desde: r[0], hasta: top, ritmos });
}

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
export async function loadCached(epds: string[], level = currentLevel()): Promise<Map<string, ExplorerData>> {
  const bucket = bucketOf(level);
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
export async function fetchMissing(epds: string[], onData: (epd: string, d: ExplorerData) => void, signal: AbortSignal,
  level = currentLevel()): Promise<FetchStop> {
  if (!supabase) return 'sin_conexion';
  const bucket = bucketOf(level);
  let sinceSave = 0;
  for (const epd of epds) {
    if (signal.aborted) return 'cancelado';
    if (memory.has(k(bucket, epd))) continue;
    if (navigator.onLine === false) return 'sin_conexion';
    for (;;) {
      const { data, error } = await supabase.rpc('explorer_fetch', { p_epd: epd, p_ratings: level.ratings, p_speeds: level.speeds });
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

export interface Uncovered {
  /** Nodo del árbol (posición en la que mueve el rival) */
  nodeId: string;
  epd: string;
  move: ExplorerMove;
  /** Fracción de tus partidas que llegan a esa jugada: frecuencia de la posición × % de la jugada */
  freq: number;
}

/**
 * Las jugadas del rival que más te pueden salir y tu libro no tiene, en todo el
 * repertorio: en cada posición donde mueve el rival, sus huecos (gapsAt),
 * pesados por lo a menudo que llegas a esa posición. De más a menos frecuente.
 */
export function uncoveredLines(nodes: { id: string; epd: string; book: string[] }[], dataOf: (epd: string) => ExplorerData | undefined,
  reach: (id: string) => number | undefined, limit = 12): Uncovered[] {
  const out: Uncovered[] = [];
  const seen = new Set<string>();
  for (const n of nodes) {
    if (seen.has(n.epd)) continue; // una posición, una vez (transposiciones)
    seen.add(n.epd);
    const d = dataOf(n.epd);
    const r = reach(n.id);
    if (!d || r === undefined) continue;
    for (const m of gapsAt(d, n.book)) out.push({ nodeId: n.id, epd: n.epd, move: m, freq: r * (m.n / d.total) });
  }
  return out.sort((a, b) => b.freq - a.freq).slice(0, limit);
}
