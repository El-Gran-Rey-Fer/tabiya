/**
 * Filtros de "Conseguir repertorios" por fuente. Se pueden activar y desactivar varias, pero siempre queda
 * al menos una. El orden de las fuentes es el de `all`.
 */
export function toggleSource(active: string[], id: string, all: string[]): string[] {
  if (active.includes(id)) return active.length === 1 ? active : active.filter((x) => x !== id);
  return all.filter((x) => x === id || active.includes(x));
}
