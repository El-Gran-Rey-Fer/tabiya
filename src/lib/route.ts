// Rutas de la app: cada pantalla tiene su dirección. Router mínimo sobre la History API.
import { useCallback, useSyncExternalStore } from 'react';

export type PracticeRouteMode = 'due' | 'new';

/** Subpestañas de Ajustes. La primera es la de `/settings`. */
export const SETTINGS_TABS = ['general', 'estudio', 'partidas', 'cuenta'] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

export type Route =
  | { name: 'home' }
  | { name: 'reps' }
  | { name: 'stats' }
  | { name: 'settings'; tab?: SettingsTab }
  | { name: 'get-more' }
  | { name: 'privacy' }
  | { name: 'legal' }
  | { name: 'rep'; id: string; mode?: 'study' | 'stats' }
  | { name: 'practice'; mode: PracticeRouteMode }
  | { name: 'unknown' };

/** Dirección de la pantalla de entrada: Inicio. */
export const HOME_PATH = '/home';
/** Mis repertorios; cada repertorio cuelga de aquí. */
export const REPS_PATH = '/repertoires';
/** Páginas legales: se ven sin iniciar sesión. */
export const PRIVACY_PATH = '/privacy';
export const LEGAL_PATH = '/legal';

/** De una dirección a la pantalla. Tolera barra final; lo demás es 'unknown'. */
export function parseRoute(pathname: string): Route {
  const parts = pathname.split('/').filter(Boolean);
  const [a, b, c] = parts;
  if (parts.length === 0) return { name: 'unknown' };
  if (a === 'repertoires') {
    if (parts.length === 1) return { name: 'reps' };
    let id: string;
    try { id = decodeURIComponent(b); } catch { return { name: 'unknown' }; }
    if (parts.length === 2) return { name: 'rep', id };
    if (parts.length === 3 && c === 'study') return { name: 'rep', id, mode: 'study' };
    if (parts.length === 3 && c === 'stats') return { name: 'rep', id, mode: 'stats' };
    return { name: 'unknown' };
  }
  if (parts.length === 1 && a === 'home') return { name: 'home' };
  if (parts.length === 1 && a === 'stats') return { name: 'stats' };
  if (parts.length === 1 && a === 'settings') return { name: 'settings' };
  if (parts.length === 2 && a === 'settings' && (SETTINGS_TABS as readonly string[]).includes(b)) return { name: 'settings', tab: b as SettingsTab };
  if (parts.length === 1 && a === 'get-more') return { name: 'get-more' };
  if (parts.length === 1 && a === 'privacy') return { name: 'privacy' };
  if (parts.length === 1 && a === 'legal') return { name: 'legal' };
  if (parts.length === 2 && a === 'practice' && (b === 'due' || b === 'new')) return { name: 'practice', mode: b };
  return { name: 'unknown' };
}

/** De la pantalla a su dirección. */
export function pathFor(route: Route): string {
  switch (route.name) {
    case 'reps': return REPS_PATH;
    case 'stats': return '/stats';
    case 'settings': return route.tab && route.tab !== 'general' ? `/settings/${route.tab}` : '/settings';
    case 'get-more': return '/get-more';
    case 'privacy': return PRIVACY_PATH;
    case 'legal': return LEGAL_PATH;
    case 'practice': return `/practice/${route.mode}`;
    case 'rep': return `${REPS_PATH}/${encodeURIComponent(route.id)}${route.mode === 'study' ? '/study' : route.mode === 'stats' ? '/stats' : ''}`;
    default: return HOME_PATH;
  }
}

export const EVENT = 'tabiya:navigate';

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

/** Vuelve a la pantalla de la que se vino; si no se sabe cuál es, va a `fallback`. */
export function goBack(fallback: string) {
  if ((history.state as { prev?: string } | null)?.prev) history.back();
  else navigate(fallback);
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
