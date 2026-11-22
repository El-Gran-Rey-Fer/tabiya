import { useSyncExternalStore } from 'react';

/** Cómo se escriben las piezas: inglesa (N B R Q K), española (C A T D R) o con figuras. */
export type Notation = 'en' | 'es' | 'fig';
export const NOTATIONS: Notation[] = ['en', 'es', 'fig'];

const PIECES: Record<Exclude<Notation, 'en'>, Record<string, string>> = {
  es: { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' },
  fig: { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' },
};

/**
 * Una jugada en SAN (siempre en inglés por dentro) escrita en la notación elegida.
 * Solo cambian las letras mayúsculas de pieza, también la de la coronación (e8=Q).
 * Las columnas van en minúscula y el enroque es O-O, así que no se tocan.
 */
export function sanIn(san: string, notation: Notation): string {
  if (notation === 'en') return san;
  const map = PIECES[notation];
  return san.replace(/[KQRBN]/g, (p) => map[p]);
}

const KEY = 'tabiya-notacion';
const listeners = new Set<() => void>();

function read(): Notation {
  try {
    const v = localStorage.getItem(KEY);
    return NOTATIONS.includes(v as Notation) ? (v as Notation) : 'en';
  } catch { return 'en'; }
}
let current = read();

/** La jugada en la notación elegida en Ajustes. Solo para mostrar: para comparar, la SAN tal cual. */
export const fmtSan = (san: string) => sanIn(san, current);

export function setNotation(n: Notation) {
  try { localStorage.setItem(KEY, n); } catch { /* vale para esta sesión */ }
  current = n;
  listeners.forEach((l) => l());
}

/** La notación elegida; el componente se vuelve a pintar si cambia. */
export function useNotation(): [Notation, (n: Notation) => void] {
  const n = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => current);
  return [n, setNotation];
}
