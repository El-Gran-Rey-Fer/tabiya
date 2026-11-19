// Nombre de la apertura de una posición, según la base de Lichess (CC0).
import type { Repertoire } from './repertoire';
// Se carga aparte la primera vez que se pide, para no frenar el arranque.

type Names = Record<string, string>;
let names: Names | null = null;
let loading: Promise<Names> | null = null;

export function loadOpenings(): Promise<Names> {
  loading ??= import('../data/openings.json').then((m) => (names = m.default as Names));
  return loading;
}

/**
 * Nombre de la apertura en una línea: el de la última posición de la línea
 * que tenga nombre (como en Lichess, el nombre se mantiene hasta que cambia).
 */
export function openingName(epds: string[]): string | undefined {
  if (!names) return undefined;
  for (let i = epds.length - 1; i >= 0; i--) {
    const n = names[epds[i]];
    if (n) return n;
  }
  return undefined;
}

/** Quita el código ECO del principio: "B90 Sicilian Defense: Najdorf" → "Sicilian Defense: Najdorf". */
export const withoutEco = (name: string) => name.replace(/^[A-E]\d\d\s+/, '');

/**
 * Nombre propuesto para un repertorio: la apertura de la última posición que
 * comparten todas sus líneas (se sigue el tronco mientras haya una sola jugada).
 */
export function suggestName(rep: Repertoire): string | undefined {
  const trunk = [rep.root];
  const seen = new Set(trunk);
  for (let at = rep.root; ;) {
    const next = rep.moves.get(at);
    if (next?.length !== 1 || seen.has(next[0].to)) break;
    at = next[0].to;
    trunk.push(at);
    seen.add(at);
  }
  const n = openingName(trunk);
  return n && withoutEco(n);
}

