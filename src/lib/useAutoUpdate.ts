import { useEffect, useRef } from 'react';
import { fetchServedSha, IDLE_RELOAD_MS, isNewVersion, reloadFresh, shouldReload } from './version';

const TRIED_KEY = 'tabiya-recarga-sha';
const read = () => { try { return localStorage.getItem(TRIED_KEY); } catch { return null; } };
const write = (sha: string) => { try { localStorage.setItem(TRIED_KEY, sha); } catch { /* sin almacenamiento: se recarga igual, una vez por carga de página */ } };

/**
 * Si hay una versión nueva publicada (/version.json distinto del commit de esta copia), la app se recarga sola,
 * una vez por versión: nada más entrar si aún no has tocado nada, o tras 60 s sin tocar nada; nunca estudiando
 * (entonces, en la próxima entrada). La versión se mira al arrancar y al volver a la app, con conexión; sin
 * comprobaciones periódicas. En local (sin commit) no hace nada.
 */
export function useAutoUpdate({ studying }: { studying: boolean }) {
  const studyingRef = useRef(studying);
  const rearm = useRef<() => void>(() => {});
  useEffect(() => { studyingRef.current = studying; rearm.current(); }, [studying]);

  useEffect(() => {
    if (!__APP_SHA__) return;
    let pending: string | null = null;
    let touched = false;
    let lastTouch = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const evaluate = () => {
      if (!pending) return;
      const idleMs = Date.now() - lastTouch;
      if (shouldReload({ pendingSha: pending, triedSha: read(), touched, idleMs, studying: studyingRef.current })) {
        const sha = pending;
        write(sha); // marcada ya, para no lanzar dos a la vez
        void reloadFresh().then((ok) => {
          if (ok) return;
          // No se pudo instalar: se olvida el intento y se vuelve a mirar en la próxima vuelta a la app.
          write('');
          pending = null;
        });
      }
    };
    // Con una versión pendiente, se vuelve a mirar cuando se cumplan los 60 s sin tocar nada.
    const arm = () => {
      clearTimeout(timer);
      if (!pending) return;
      timer = setTimeout(evaluate, Math.max(0, IDLE_RELOAD_MS - (Date.now() - lastTouch)) + 50);
      evaluate();
    };
    rearm.current = arm;

    const check = async () => {
      if (!navigator.onLine) return;
      const served = await fetchServedSha();
      if (isNewVersion(__APP_SHA__, served)) { pending = served; arm(); }
    };
    const onTouch = (e: Event) => {
      lastTouch = Date.now();
      if (e.type !== 'wheel') touched = true;
      if (pending) arm();
    };
    const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
    const events = ['pointerdown', 'keydown', 'touchstart', 'wheel'] as const;
    events.forEach((n) => window.addEventListener(n, onTouch, { passive: true }));
    document.addEventListener('visibilitychange', onVisible);
    void check();
    return () => {
      clearTimeout(timer);
      rearm.current = () => {};
      events.forEach((n) => window.removeEventListener(n, onTouch));
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
}
