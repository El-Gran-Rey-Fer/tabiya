import { useSyncExternalStore } from 'react';

/** Tema elegido: claro, oscuro o el del sistema. Se guarda en este dispositivo. */
export type ThemePref = 'light' | 'dark' | 'auto';

const KEY = 'tabiya-tema';
// Color de la barra del sistema en el móvil (la app instalada): el fondo de cada tema.
const BAR: Record<'light' | 'dark', string> = { light: '#f3ecd4', dark: '#1c1412' };
const listeners = new Set<() => void>();
const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

function read(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function resolveTheme(pref: ThemePref): 'light' | 'dark' {
  return pref === 'auto' ? (media?.matches ? 'dark' : 'light') : pref;
}

/** Pone el tema en <html data-theme> y en la barra del sistema. */
export function applyTheme(pref = read()) {
  const theme = resolveTheme(pref);
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[theme]);
}

export function setThemePref(pref: ThemePref) {
  try {
    if (pref === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch { /* sin almacenamiento: vale para esta sesión */ }
  current = pref;
  applyTheme(pref);
  listeners.forEach((l) => l());
}

let current = read();
// En automático, si el sistema cambia de claro a oscuro, la app también.
media?.addEventListener('change', () => { if (current === 'auto') applyTheme('auto'); });

export function useThemePref(): [ThemePref, (p: ThemePref) => void] {
  const pref = useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => current,
  );
  return [pref, setThemePref];
}
