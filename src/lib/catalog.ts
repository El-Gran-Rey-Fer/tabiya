import { t } from '../i18n';
import { supabase } from './supabase';

/** PGN de un curso del catálogo de "Conseguir repertorios". Las jugadas viven en la base de datos, no en el código. */
export async function fetchCourse(study: string): Promise<string> {
  if (!supabase) throw new Error(t('errores.sinSupabase'));
  const { data, error } = await supabase.from('catalog_courses').select('pgn').eq('study', study.split('/')[0]).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error(t('conseguir.noDisponible'));
  return data.pgn as string;
}
