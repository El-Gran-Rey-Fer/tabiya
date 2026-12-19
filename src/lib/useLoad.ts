import { useCallback, useEffect, useRef, useState } from 'react';

export interface Loaded<T> { data: T | undefined; error: string | null; loading: boolean; retry: () => void }

/**
 * Carga un dato y lo cambia solo cuando cambia `key` (otro color, otro repertorio...). Si solo cambia `tick`
 * (los datos se refrescan por detrás), se queda lo que había y se sustituye al llegar lo nuevo: sin parpadeo.
 * Si falla, `error` lleva el mensaje y `data` queda vacío: la pantalla dice "sin datos", nunca un cero inventado.
 */
export function useLoad<T>(key: string, load: () => Promise<T>, tick = 0, enabled = true): Loaded<T> {
  const [state, setState] = useState<{ key: string; data?: T; error: string | null; done: boolean }>({ key, error: null, done: false });
  const [retries, setRetries] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    setState((s) => (s.key === key ? { ...s, error: null } : { key, error: null, done: false }));
    loadRef.current().then(
      (data) => { if (live) setState({ key, data, error: null, done: true }); },
      (e: unknown) => { if (live) setState({ key, error: e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e), done: true }); },
    );
    return () => { live = false; };
  }, [key, tick, retries, enabled]);
  const retry = useCallback(() => setRetries((n) => n + 1), []);
  const current = state.key === key;
  return { data: current ? state.data : undefined, error: current ? state.error : null, loading: !current || !state.done, retry };
}
