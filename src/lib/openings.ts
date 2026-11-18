// Nombre de la apertura de una posición, según la base de Lichess (CC0).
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
