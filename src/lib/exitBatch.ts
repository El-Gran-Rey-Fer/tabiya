// Tamaño de las tandas del refresco de salidas del libro (lógica pura, sin dependencias).

/** Tamaño de tanda inicial y mínimo del refresco de salidas (partidas por llamada). */
export const EXIT_BATCH_START = 300;
export const EXIT_BATCH_MIN = 25;

/** ¿El error es el corte por tiempo de Postgres (statement timeout, código 57014)? */
export function isStatementTimeout(e: unknown): boolean {
  const x = (e ?? {}) as { code?: unknown; message?: unknown };
  return x.code === '57014' || (typeof x.message === 'string' && x.message.includes('statement timeout'));
}

/** Tamaño de la tanda tras un timeout: la mitad, sin bajar del mínimo. Null si ya estaba al mínimo (no se puede reducir más). */
export function reduceExitBatch(size: number): number | null {
  if (size <= EXIT_BATCH_MIN) return null;
  return Math.max(EXIT_BATCH_MIN, Math.floor(size / 2));
}
