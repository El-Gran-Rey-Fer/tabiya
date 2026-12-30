import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { redFetch } from './red';

// Se queda solo con el origen (https://xxxx.supabase.co): ignora espacios,
// saltos de línea y rutas pegadas por error, como /rest/v1/.
function cleanUrl(raw: string | undefined): string | undefined {
  if (!raw?.trim()) return undefined;
  try {
    return new URL(raw.trim()).origin;
  } catch {
    console.error('VITE_SUPABASE_URL no es una URL válida');
    return undefined;
  }
}

const url = cleanUrl(import.meta.env.VITE_SUPABASE_URL as string | undefined);
// Clave pública (publishable / anon). Es segura en el navegador porque
// la base de datos aplica RLS a todas las tablas.
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true }, global: { fetch: redFetch(key) } })
    : null;
