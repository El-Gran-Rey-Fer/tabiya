import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

/** Si se pulsa Salir en una vista previa, no se vuelve a entrar sola en esa pestaña. */
export const NO_AUTO = 'tabiya-sin-entrada-automatica';

/** Sesión actual de Supabase; undefined mientras se comprueba. */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null);
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session && __TEST_LOGIN__ && !sessionStorage.getItem(NO_AUTO)) {
        const { data: d, error } = await supabase!.auth.signInWithPassword(__TEST_LOGIN__);
        if (error) console.error('No se pudo entrar con la cuenta de prueba:', error.message);
        setSession(d.session);
      } else setSession(data.session);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}
