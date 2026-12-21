/** Un fallo por tiempo: Supabase corta la consulta (statement timeout) o la petición se queda sin respuesta. */
export function isTimeoutError(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  return /statement timeout|canceling statement|timed? ?out|timeout|57014|504/i.test(msg);
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Ejecuta una carga y, si falla por tiempo, la repite una sola vez tras `delay` ms.
 * Cualquier otro error sale tal cual, sin reintento.
 */
export async function loadWithRetry<T>(load: () => Promise<T>, delay = 2000, wait: (ms: number) => Promise<void> = sleep): Promise<T> {
  try {
    return await load();
  } catch (e) {
    if (!isTimeoutError(e)) throw e;
    await wait(delay);
    return load();
  }
}
