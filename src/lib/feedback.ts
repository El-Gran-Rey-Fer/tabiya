import i18n, { t } from '../i18n';
import { supabase } from './supabase';
import { resolveTheme, type ThemePref } from './useTheme';

export type FeedbackKind = 'fallo' | 'idea' | 'otro';
export const FEEDBACK_KINDS: FeedbackKind[] = ['fallo', 'idea', 'otro'];
export const FEEDBACK_MAX = 5000;

/** Lo que se manda junto al texto para poder reproducir un fallo. Nada personal. */
export function feedbackContext(screen: string) {
  let pref: ThemePref = 'auto';
  try { pref = (localStorage.getItem('tabiya-tema') as ThemePref) || 'auto'; } catch { /* sin almacenamiento */ }
  return {
    pantalla: screen,
    version: __APP_VERSION__,
    navegador: navigator.userAgent.slice(0, 300),
    ventana: `${innerWidth}x${innerHeight}`,
    tema: resolveTheme(pref),
    idioma: i18n.language,
    instalada: matchMedia('(display-mode: standalone)').matches,
    conexion: navigator.onLine,
  };
}

export async function sendFeedback(tipo: FeedbackKind, texto: string, screen: string) {
  if (!supabase) throw new Error(t('errores.sinSupabase'));
  const clean = texto.trim();
  if (!clean) throw new Error(t('comentarios.vacio'));
  // Sin .select(): el usuario puede escribir, pero no leer la tabla.
  const { error } = await supabase.from('comentarios').insert({ tipo, texto: clean.slice(0, FEEDBACK_MAX), contexto: feedbackContext(screen) });
  if (error) throw error;
}
