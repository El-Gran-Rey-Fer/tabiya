// Rutas de la app: cada pantalla tiene su dirección. Router mínimo sobre la History API.
import { useCallback, useSyncExternalStore } from 'react';

export type PracticeRouteMode = 'due' | 'new';

export type Route =
  | { name: 'reps' }
  | { name: 'stats' }
  | { name: 'settings' }
  | { name: 'rep'; id: string; mode?: 'study' | 'stats' }
  | { name: 'practice'; mode: PracticeRouteMode }
  | { name: 'unknown' };

/** Dirección de la pantalla de entrada: Mis repertorios. */
export const HOME_PATH = '/repertorios';

/** De una dirección a la pantalla. Tolera barra final; lo demás es 'unknown'. */
export function parseRoute(pathname: string): Route {
  const parts = pathname.split('/').filter(Boolean);
  const [a, b, c] = parts;
  if (parts.length === 0) return { name: 'unknown' };
  if (a === 'repertorios') {
    if (parts.length === 1) return { name: 'reps' };
    let id: string;
    try { id = decodeURIComponent(b); } catch { return { name: 'unknown' }; }
    if (parts.length === 2) return { name: 'rep', id };
    if (parts.length === 3 && c === 'estudio') return { name: 'rep', id, mode: 'study' };
    if (parts.length === 3 && c === 'estadisticas') return { name: 'rep', id, mode: 'stats' };
    return { name: 'unknown' };
  }
  if (parts.length === 1 && a === 'estadisticas') return { name: 'stats' };
  if (parts.length === 1 && a === 'ajustes') return { name: 'settings' };
  if (parts.length === 2 && a === 'practica' && (b === 'due' || b === 'new')) return { name: 'practice', mode: b };
  return { name: 'unknown' };
}

/** De la pantalla a su dirección. */
export function pathFor(route: Route): string {
  switch (route.name) {
    case 'stats': return '/estadisticas';
    case 'settings': return '/ajustes';
    case 'practice': return `/practica/${route.mode}`;
    case 'rep': return `${HOME_PATH}/${encodeURIComponent(route.id)}${route.mode === 'study' ? '/estudio' : route.mode === 'stats' ? '/estadisticas' : ''}`;
    default: return HOME_PATH;
  }
}

const EVENT = 'tabiya:navigate';

/** Va a otra dirección sin recargar. `replace` no añade entrada al historial (Atrás se salta esta pantalla). */
export function navigate(path: string, replace = false) {
  const now = location.pathname;
  if (!replace && now === path.split(/[?#]/)[0]) return;
  if (replace) history.replaceState(history.state, '', path);
  else history.pushState({ prev: now }, '', path);
  window.dispatchEvent(new Event(EVENT));
}

/**
 * Sube a una pantalla "de arriba" (p. ej. de un repertorio a la lista): si la entrada anterior del historial
 * es esa misma, se usa Atrás para no apilar la misma pantalla dos veces; si no, se navega.
 */
export function goUp(path: string) {
  if ((history.state as { prev?: string } | null)?.prev === path) history.back();
  else navigate(path);
}

function subscribe(cb: () => void) {
  window.addEventListener('popstate', cb);
  window.addEventListener(EVENT, cb);
  return () => { window.removeEventListener('popstate', cb); window.removeEventListener(EVENT, cb); };
}

/** Pantalla actual según la dirección del navegador; se actualiza con Atrás/Adelante y con navigate. */
export function useRoute(): { route: Route; path: string; go: (route: Route, replace?: boolean) => void } {
  const path = useSyncExternalStore(subscribe, () => location.pathname);
  const go = useCallback((route: Route, replace = false) => navigate(pathFor(route), replace), []);
  return { route: parseRoute(path), path, go };
}
