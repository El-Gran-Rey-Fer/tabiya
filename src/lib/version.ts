// ¿Hay una versión nueva publicada? El servicio de la app (service worker) la detecta a veces tarde o nunca
// (en el móvil con la app instalada pasó), así que se compara también con /version.json, que sirve el commit publicado.
// Si la hay, la app se recarga sola, pero solo cuando no molesta (ver shouldReload).

/** Hay versión nueva solo si ambos commits son texto y son distintos (en local, sin commit, nunca). */
export function isNewVersion(running: string | null, served: string | null | undefined): boolean {
  return !!running && !!served && running !== served;
}

/** El commit que sirve el servidor ahora mismo, o null si no se puede saber (sin red, respuesta rara). */
export async function fetchServedSha(): Promise<string | null> {
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const d = (await res.json()) as { sha?: unknown } | null;
    return typeof d?.sha === 'string' && d.sha ? d.sha : null;
  } catch {
    return null;
  }
}

/** Actualizar de verdad: quita los service workers, vacía las cachés y recarga. Siempre acaba recargando. */
export async function reloadFresh(): Promise<void> {
  try {
    const regs = await navigator.serviceWorker?.getRegistrations?.();
    await Promise.all((regs ?? []).map((r) => r.unregister().catch(() => false)));
  } catch { /* se sigue */ }
  try {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k).catch(() => false)));
  } catch { /* se sigue */ }
  location.reload();
}

/** Segundos sin tocar nada tras los que se recarga sola (si no está estudiando). */
export const IDLE_RELOAD_MS = 60_000;

/**
 * ¿Recargar ya por una versión nueva? Solo si hay una pendiente que no se haya intentado ya (evita bucles),
 * nunca estudiando, y o bien nada más entrar (sin haber tocado nada) o tras 60 s sin tocar nada.
 */
export function shouldReload(x: { pendingSha: string | null; triedSha: string | null; touched: boolean; idleMs: number; studying: boolean }): boolean {
  if (!x.pendingSha || x.studying || x.triedSha === x.pendingSha) return false;
  return !x.touched || x.idleMs >= IDLE_RELOAD_MS;
}
