import { useEffect, useRef, useState } from 'react';
import { refreshGameExits, usePositionsProgress } from './gamesStore';
import { exitsStale } from './estadisticasApi';
import { shouldContinueExits } from './statsLayout';

export interface ExitsFresh {
  /** Sube cuando las salidas del libro se han recalculado: hay que volver a pedir los datos de partidas */
  tick: number;
  busy: boolean;
  progress: { done: number; total: number } | null;
  error: string | null;
  /** Vuelve a comprobar (tras cambiar el libro) */
  recheck: () => void;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));

/**
 * Las estadísticas de partidas se leen de las salidas del libro guardadas. Si el libro cambió o hay partidas
 * nuevas, se recalculan por tandas (como mucho una pasada por comprobación) y `tick` sube al acabar.
 */
export function useExitsFresh(enabled: boolean): ExitsFresh {
  const fill = usePositionsProgress();
  const [tick, setTick] = useState(0);
  const [check, setCheck] = useState(0);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  useEffect(() => {
    if (!enabled || running.current) return;
    let live = true;
    running.current = true;
    void (async () => {
      let done = 0;
      try {
        if (!(await exitsStale())) return;
        setBusy(true); setError(null);
        for (let round = 1; ; round++) {
          const b = await refreshGameExits();
          done = b.restart ? 0 : done + b.computed;
          if (live) setProgress({ done, total: done + b.remaining });
          if (!shouldContinueExits(b, round)) break;
        }
        if (live) setTick((n) => n + 1);
      } catch (e) {
        // Lo ya calculado está guardado: se recarga para enseñarlo.
        if (live) { setError(message(e)); if (done > 0) setTick((n) => n + 1); }
      } finally {
        running.current = false;
        if (live) { setBusy(false); setProgress(null); }
      }
    })();
    return () => { live = false; running.current = false; };
  }, [enabled, check, fill.reloads]);
  return { tick: tick + fill.reloads, busy, progress, error, recheck: () => setCheck((n) => n + 1) };
}
