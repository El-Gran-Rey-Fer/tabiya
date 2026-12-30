import { useEffect, useState } from 'react';
import { isAuthRetryableFetchError, type AuthChangeEvent, type Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { isNetworkError, setLocalUser } from './local';
import { flushReviews } from './store';
import { pullSettings } from './settingsSync';

/** Si se pulsa Salir en una vista previa, no se vuelve a entrar sola en esa pestaña. */
export const NO_AUTO = 'tabiya-sin-entrada-automatica';

/**
 * Último usuario que entró en este dispositivo. La app arranca directamente con él y su copia,
 * sin esperar a la red. Si Supabase no puede renovar la sesión (sin conexión, o una red que no
 * responde), se sigue con la copia; solo se sale si el usuario sale o el servidor la da por acabada.
 */
const LAST_USER = 'tabiya-ultimo-usuario';
export interface LastUser { id: string; email?: string }

const readLast = (): LastUser | null => {
  try { return JSON.parse(localStorage.getItem(LAST_USER) ?? 'null'); } catch { return null; }
};
const writeLast = (u: LastUser | null) => {
  try { u ? localStorage.setItem(LAST_USER, JSON.stringify(u)) : localStorage.removeItem(LAST_USER); } catch { /* sin almacenamiento */ }
};
/** Sesión mínima para usar la app sin conexión (solo lectura y repasos en cola). */
const offlineSession = (u: LastUser) => ({ user: { id: u.id, email: u.email }, offline: true }) as unknown as Session;
export const isOfflineSession = (s: Session | null | undefined) => !!(s as { offline?: boolean } | null)?.offline;

/**
 * Qué hacer con lo que dice Supabase sobre la sesión.
 * - 'sesion': hay sesión confirmada.
 * - 'copia': no se sabe (red): seguir con el último usuario y su copia.
 * - 'fuera': no hay sesión de verdad: a la pantalla de entrada.
 * - 'nada': aviso que no decide (Supabase avisa con sesión vacía cuando no llega a la red).
 */
export function decideSession(
  s: Session | null, last: LastUser | null,
  from: { event: AuthChangeEvent } | { error?: unknown }, online: boolean,
): 'sesion' | 'copia' | 'fuera' | 'nada' {
  if (s) return 'sesion';
  if ('event' in from) return from.event === 'SIGNED_OUT' ? 'fuera' : 'nada';
  if (!last) return 'fuera';
  return !online || (from.error && (isAuthRetryableFetchError(from.error) || isNetworkError(from.error))) ? 'copia' : 'fuera';
}

/** Sesión actual de Supabase; undefined mientras se comprueba. */
export function useSession(): Session | null | undefined {
  const [session, setSessionRaw] = useState<Session | null | undefined>(() => {
    if (!supabase) return null;
    const last = readLast();
    if (!last) return undefined;
    setLocalUser(last.id); // la copia se lee ya, antes de que conteste Supabase
    return offlineSession(last);
  });

  useEffect(() => {
    if (!supabase) return;
    const set = (s: Session | null, from: { event: AuthChangeEvent } | { error?: unknown }) => {
      const last = readLast();
      const que = decideSession(s, last, from, navigator.onLine !== false);
      if (que === 'sesion') {
        writeLast({ id: s!.user.id, email: s!.user.email });
        setLocalUser(s!.user.id);
        setSessionRaw(s);
        void flushReviews();
        void pullSettings();
      } else if (que === 'copia') {
        setLocalUser(last!.id);
        setSessionRaw((prev) => (prev && isOfflineSession(prev) ? prev : offlineSession(last!)));
      } else if (que === 'fuera') {
        writeLast(null);
        setLocalUser(null);
        setSessionRaw(null);
      }
    };
    supabase.auth.getSession().then(async ({ data, error }) => {
      if (!data.session && !error && __TEST_LOGIN__ && !sessionStorage.getItem(NO_AUTO)) {
        const { data: d, error: e } = await supabase!.auth.signInWithPassword(__TEST_LOGIN__);
        if (e) console.error('No se pudo entrar con la cuenta de prueba:', e.message);
        set(d.session, { error: e });
      } else set(data.session, { error });
    });
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'SIGNED_OUT') writeLast(null); // Salir de verdad: sin acceso a la copia
      set(s, { event });
    });
    // Al volver la conexión: renovar la sesión (si hacía falta) y subir los repasos.
    const online = () => { supabase!.auth.getSession().then(({ data, error }) => set(data.session, { error })); };
    window.addEventListener('online', online);
    const timer = window.setInterval(() => void flushReviews(), 60e3);
    return () => { data.subscription.unsubscribe(); window.removeEventListener('online', online); clearInterval(timer); };
  }, []);
  return session;
}
