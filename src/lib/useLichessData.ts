import { useEffect, useState } from 'react';
import { fetchMissing, loadCached, rivalPositions, useLichessLevel, type ExplorerData, type FetchStop } from './explorer';
import type { Repertoire } from './repertoire';
import type { Tree } from './tree';

export type LichessState = { done: number; total: number; stop?: FetchStop } | null;

/**
 * Datos de Lichess de las posiciones del rival de un repertorio, al nivel elegido
 * en Ajustes: primero lo guardado y, poco a poco, lo que falte (de las posiciones
 * más cercanas al principio a las más profundas). Se para al salir.
 */
export function useLichessData(rep: Repertoire, tree: Tree, enabled = true): { data: Map<string, ExplorerData>; state: LichessState } {
  const [data, setData] = useState<Map<string, ExplorerData>>(new Map());
  const [state, setState] = useState<LichessState>(null);
  const [level] = useLichessLevel();
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    const plyOf = new Map<string, number>();
    for (const n of tree.byId.values()) if (!plyOf.has(n.epd)) plyOf.set(n.epd, n.ply);
    const epds = rivalPositions(rep).sort((a, b) => (plyOf.get(a) ?? 99) - (plyOf.get(b) ?? 99));
    loadCached(epds, level).then((have) => {
      if (ctrl.signal.aborted) return;
      setData(new Map(have));
      const missing = epds.filter((e) => !have.has(e));
      setState(missing.length ? { done: have.size, total: epds.length } : null);
      if (!missing.length) return;
      let batch = new Map<string, ExplorerData>();
      const flush = () => { const b = batch; batch = new Map(); if (b.size) setData((m) => new Map([...m, ...b])); };
      fetchMissing(missing, (epd, d) => {
        batch.set(epd, d);
        if (batch.size >= 20) flush();
        setState((s) => (s ? { ...s, done: s.done + 1 } : s));
      }, ctrl.signal, level).then((stop) => {
        if (ctrl.signal.aborted) return;
        flush();
        setState((s) => (s && stop !== 'hecho' ? { ...s, stop } : null));
      });
    });
    return () => ctrl.abort();
  }, [enabled, rep, tree, level]);
  return { data, state };
}
