// Ajustes en la cuenta: se guardan en el dispositivo (para que funcionen sin
// conexión) y en el servidor (user_settings), y al entrar se traen los de la
// cuenta. Así, lo que eliges en el móvil vale en el ordenador y al revés.
// El tema y el sonido se quedan en cada dispositivo: dependen de dónde estás.

import { supabase } from './supabase';

/** Ajustes que viajan con la cuenta. */
export const SYNCED_SETTINGS = [
  'tabiya-notacion', 'tabiya-ajustes-estudio',
  'tabiya-porcentajes', 'tabiya-nombres-rama', 'tabiya-arbol-aciertos', 'tabiya-desviaciones-al-repaso', 'tabiya-idioma', 'tabiya-inicio',
] as const;
export type SyncedSetting = (typeof SYNCED_SETTINGS)[number];

const EVENT = 'tabiya-ajustes-de-la-cuenta';

export function readSetting(key: SyncedSetting): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

/** Guarda un ajuste aquí y en la cuenta. Sin conexión, se queda aquí y se sube al volver a entrar. */
export function saveSetting(key: SyncedSetting, value: string) {
  try { localStorage.setItem(key, value); } catch { /* vale para esta sesión */ }
  setPending(key, true);
  void push(key, value);
}

/** Cambios que aún no han llegado a la cuenta (sin conexión): no los pisa lo que haya allí. */
const PENDING = 'tabiya-ajustes-sin-subir';

function pending(): SyncedSetting[] {
  try { return JSON.parse(localStorage.getItem(PENDING) ?? '[]') as SyncedSetting[]; } catch { return []; }
}

function setPending(key: SyncedSetting, on: boolean) {
  try {
    const rest = pending().filter((k) => k !== key);
    localStorage.setItem(PENDING, JSON.stringify(on ? [...rest, key] : rest));
  } catch { /* */ }
}

async function pushPending() {
  for (const key of pending()) {
    const value = readSetting(key);
    if (value !== null) await push(key, value);
  }
}

if (typeof window !== 'undefined') window.addEventListener('online', () => void pushPending());

async function push(key: SyncedSetting, value: string) {
  if (!supabase || navigator.onLine === false) return;
  const { data } = await supabase.auth.getSession();
  if (!data.session) return;
  const { error } = await supabase.rpc('set_user_setting', { p_key: key, p_value: value });
  if (error) console.warn('No se pudo guardar el ajuste en la cuenta:', error.message);
  // Si mientras subía se ha vuelto a cambiar, sigue pendiente.
  else if (readSetting(key) === value) setPending(key, false);
}

/** Para volver a leer los ajustes cuando llegan los de la cuenta. */
export function onSettingsPulled(fn: () => void): () => void {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}

/**
 * Al entrar: lo que hay en la cuenta manda, salvo lo cambiado aquí sin conexión, que se sube. Lo que solo está en este dispositivo
 * (elegido antes de que los ajustes fueran a la cuenta) se sube.
 */
let pulling: Promise<boolean> | null = null;
/** Devuelve si se ha podido leer lo de la cuenta. */
export function pullSettings(): Promise<boolean> {
  // Al entrar llegan varios avisos de sesión seguidos: una sola consulta.
  pulling ??= doPull().finally(() => { pulling = null; });
  return pulling;
}

async function doPull(): Promise<boolean> {
  if (!supabase || navigator.onLine === false) return false;
  await pushPending();
  const { data, error } = await supabase.from('user_settings').select('data').maybeSingle();
  if (error) { console.warn('No se pudieron traer los ajustes de la cuenta:', error.message); return false; }
  const remote = (data?.data ?? {}) as Record<string, unknown>;
  let changed = false;
  for (const key of SYNCED_SETTINGS) {
    const value = remote[key];
    const local = readSetting(key);
    if (pending().includes(key)) continue;
    if (typeof value === 'string') {
      if (value !== local) {
        try { localStorage.setItem(key, value); changed = true; } catch { /* */ }
      }
    } else if (local !== null) {
      void push(key, local);
    }
  }
  if (changed) window.dispatchEvent(new Event(EVENT));
  return true;
}
