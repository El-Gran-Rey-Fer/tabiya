// Errores del Inicio: dónde te sales de tu repertorio en tus partidas (recent_mistakes_v2).
// El que aciertas estudiando se queda hoy marcado como hecho; desde mañana ya no sale.
import { t } from '../i18n';
import type { Color } from './repertoire';
import { cachedFast, flushReviews, type FastOptions } from './store';
import { supabase } from './supabase';

/** Una posición en la que te saliste. Nunca trae la jugada del repertorio. */
export interface Mistake {
  epd: string;
  color: Color;
  /** Lo que más veces jugaste ahí (SAN) */
  played: string;
  ply: number;
  times: number;
  lastAt: string | null;
  repertoireId: string | null;
  /** De las más repetidas del último mes; si no, de las últimas */
  repeated: boolean;
  /** Cuándo lo acertaste estudiando después del último fallo; null si no lo has hecho */
  hitAt: string | null;
}

export const MISTAKE_DAYS = 30;

interface Row { epd: string; color: Color; played: string; ply: number; times: number; last_at: string | null; repertoire_id: string | null; repeated: boolean; hit_at: string | null }

export const toMistake = (r: Row): Mistake => ({
  epd: r.epd, color: r.color, played: r.played, ply: r.ply, times: r.times, lastAt: r.last_at, repertoireId: r.repertoire_id, repeated: r.repeated, hitAt: r.hit_at,
});

/** La medianoche de hoy, en la hora del dispositivo. */
const dayStart = (now: number) => new Date(new Date(now).setHours(0, 0, 0, 0));

/**
 * Lo que se enseña hoy. La copia del dispositivo puede ser de otro día: lo acertado antes de hoy se quita.
 * done: acertado hoy.
 */
export function todayMistakes(list: Mistake[], now = Date.now()): (Mistake & { done: boolean })[] {
  const start = dayStart(now).getTime();
  return list.flatMap((m) => {
    const hit = m.hitAt ? Date.parse(m.hitAt) : null;
    return hit !== null && hit < start ? [] : [{ ...m, done: hit !== null }];
  });
}

export async function loadMistakes(opts?: FastOptions<Mistake[]>, now = Date.now()): Promise<Mistake[]> {
  return cachedFast('mistakes', async () => {
    if (!supabase) throw new Error(t('errores.sinSupabase'));
    if (navigator.onLine === false) throw new Error('Failed to fetch');
    // Al volver de practicar, el acierto tiene que estar subido. Dos veces: una subida ya en marcha puede no llevarlo.
    await flushReviews();
    await flushReviews();
    const { data, error } = await supabase.rpc('recent_mistakes_v2', {
      p_since: new Date(now - MISTAKE_DAYS * 864e5).toISOString(), p_day_start: dayStart(now).toISOString(),
    });
    if (error) throw error;
    return ((data ?? []) as Row[]).map(toMistake);
  }, (v) => v, (v) => v, () => true, opts);
}
