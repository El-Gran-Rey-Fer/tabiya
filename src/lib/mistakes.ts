// Errores del Inicio: dónde te sales de tu repertorio en tus partidas (recent_mistakes).
import { t } from '../i18n';
import type { Color } from './repertoire';
import { cachedFast, type FastOptions } from './store';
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
}

export const MISTAKE_DAYS = 30;

interface Row { epd: string; color: Color; played: string; ply: number; times: number; last_at: string | null; repertoire_id: string | null; repeated: boolean }

export const toMistake = (r: Row): Mistake => ({
  epd: r.epd, color: r.color, played: r.played, ply: r.ply, times: r.times, lastAt: r.last_at, repertoireId: r.repertoire_id, repeated: r.repeated,
});

export async function loadMistakes(opts?: FastOptions<Mistake[]>, now = Date.now()): Promise<Mistake[]> {
  return cachedFast('mistakes', async () => {
    if (!supabase) throw new Error(t('errores.sinSupabase'));
    if (navigator.onLine === false) throw new Error('Failed to fetch');
    const { data, error } = await supabase.rpc('recent_mistakes', { p_since: new Date(now - MISTAKE_DAYS * 864e5).toISOString() });
    if (error) throw error;
    return ((data ?? []) as Row[]).map(toMistake);
  }, (v) => v, (v) => v, () => true, opts);
}
