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

/** Tope de espera a que la versión nueva quede instalada (con mala red puede no acabar). */
export const UPDATE_WAIT_MS = 60_000;

/** Espera a que un service worker termine de instalarse y se active; false si la instalación falla. */
function activated(worker: ServiceWorker): Promise<boolean> {
  return new Promise((resolve) => {
    const look = () => {
      if (worker.state !== 'activated' && worker.state !== 'redundant') return;
      worker.removeEventListener('statechange', look);
      resolve(worker.state === 'activated');
    };
    worker.addEventListener('statechange', look);
    look();
  });
}

async function installUpdate(): Promise<boolean> {
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg) return true; // sin service worker no hay copia que cuidar
  await reg.update();
  const worker = reg.installing ?? reg.waiting;
  return worker ? activated(worker) : true;
}

/**
 * Recarga con la versión nueva sin perder la copia sin conexión: no se borra nada. Se pide al service worker
 * que se actualice y solo se recarga cuando la versión nueva está instalada entera. Si no se consigue
 * (sin red, instalación fallida o demasiado lenta), se sigue con la copia actual y devuelve false.
 */
export async function reloadFresh(waitMs = UPDATE_WAIT_MS): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), waitMs); });
  const ready = await Promise.race([installUpdate().catch(() => false), late]);
  clearTimeout(timer);
  if (ready) location.reload();
  return ready;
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
