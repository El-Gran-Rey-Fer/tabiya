import { useEffect, useRef, useState } from 'react';
import { loadRepertoire } from './store';
import { buildTree, type Tree } from './tree';
import type { Repertoire } from './repertoire';

export interface TreeEntry { rep: Repertoire; tree: Tree }

/**
 * Los árboles de los repertorios que hacen falta para poner nombre a las líneas (se piden una vez cada uno).
 * Si uno no carga, esa línea se queda sin texto en lugar de bloquear la pantalla.
 */
export function useTrees(ids: string[], preset?: { id: string; rep: Repertoire }): { get: (id: string) => TreeEntry | undefined; version: number } {
  const [map, setMap] = useState<Map<string, TreeEntry>>(new Map());
  const requested = useRef(new Set<string>());
  const key = ids.join(',');
  useEffect(() => {
    for (const id of ids) {
      if (!id || requested.current.has(id) || (preset && preset.id === id)) continue;
      requested.current.add(id);
      loadRepertoire(id).then((r) => setMap((m) => new Map(m).set(id, { rep: r.repertoire, tree: buildTree(r.repertoire) }))).catch(() => {});
    }
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const presetEntry = useRef<{ id: string; entry: TreeEntry } | null>(null);
  if (preset && presetEntry.current?.id !== preset.id) presetEntry.current = { id: preset.id, entry: { rep: preset.rep, tree: buildTree(preset.rep) } };
  return { get: (id) => (preset && preset.id === id ? presetEntry.current?.entry : map.get(id)), version: map.size };
}
