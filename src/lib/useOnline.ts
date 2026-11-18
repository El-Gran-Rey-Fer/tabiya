import { useEffect, useState } from 'react';
import { onQueueChange, queued } from './local';

/** ¿Hay conexión? (según el navegador; si dice que sí pero falla, store.ts usa la copia igual) */
export function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  return online;
}

/** Repasos guardados en el dispositivo y aún sin subir. */
export function usePendingReviews() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const read = () => { queued().then((q) => setN(q.length)).catch(() => {}); };
    read();
    return onQueueChange(read);
  }, []);
  return n;
}

/** Texto para los botones que necesitan conexión. */
export const NEEDS_ONLINE = 'Necesita conexión: sin conexión solo se puede ver y estudiar';
