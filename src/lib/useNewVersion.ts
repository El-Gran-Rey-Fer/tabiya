import { useEffect, useState } from 'react';
import { fetchServedSha, isNewVersion } from './version';

const EVERY = 10 * 60e3;

/**
 * ¿Hay una versión nueva publicada? Se mira al abrir, cada 10 minutos y al volver a la pestaña, solo con conexión.
 * Si esta copia no sabe su commit (local), nunca avisa.
 */
export function useNewVersion(): boolean {
  const [isNew, setIsNew] = useState(false);
  useEffect(() => {
    if (!__APP_SHA__) return;
    let live = true;
    const check = async () => {
      if (!navigator.onLine) return;
      const served = await fetchServedSha();
      if (live && isNewVersion(__APP_SHA__, served)) setIsNew(true);
    };
    void check();
    const timer = setInterval(() => void check(), EVERY);
    const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { live = false; clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, []);
  return isNew;
}
