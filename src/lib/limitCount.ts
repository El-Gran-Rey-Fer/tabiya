// Cuántas jugadas tuyas entran con un límite de estudio, de todas las que hay.
import type { ExplorerData } from './explorer';
import { buildPlan, reachOf, type Marks } from './study';
import type { Tree } from './tree';
import type { LimitChoice } from './useStudySettings';

export interface CountSource {
  tree: Tree;
  marks: Marks;
  /** Posiciones en las que mueve el rival: sin sus datos de Lichess, la frecuencia no se sabe. */
  rival: string[];
  branch?: string;
  onlyImportant?: boolean;
}

export function countWithin(sources: CountSource[], limit: LimitChoice, data?: Map<string, ExplorerData>) {
  let inside = 0, total = 0;
  for (const s of sources) {
    const base = { now: new Date(0), branch: s.branch, marks: s.marks, onlyImportant: s.onlyImportant && s.marks.any };
    const count = (maxDepth: number, minShare: number) => buildPlan(s.tree, new Map(), {
      ...base, maxDepth, minShare, reach: minShare && data ? reachOf(s.tree, (epd) => data.get(epd)) : undefined,
    }).moveInfo.size;
    total += count(0, 0);
    inside += count(limit.limit === 'depth' ? limit.maxDepth : 0, limit.limit === 'freq' ? limit.minSharePct / 100 : 0);
  }
  return { inside, total };
}
