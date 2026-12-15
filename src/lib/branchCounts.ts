import { cardKey, isNew, type CardRow } from './srs';
import type { Tree } from './tree';

export interface BranchCounts {
  /** Jugadas tuyas de la rama (la actual incluida si es tuya), cada una una vez */
  total: number;
  /** Las que ya tienen tarjeta no nueva */
  studied: number;
  /** Las que han salido acertadas en partidas reales */
  played: number;
}

/** Cuenta tus jugadas del subárbol desde `baseId`. `played` son claves cardKey(epd, to_epd). */
export function branchCounts(tree: Tree, baseId: string, cards: Map<string, CardRow>, played: Set<string>): BranchCounts {
  const out: BranchCounts = { total: 0, studied: 0, played: 0 };
  const start = tree.byId.get(baseId);
  if (!start) return out;
  const seen = new Set<string>();
  const stack = [start];
  while (stack.length) {
    const n = stack.pop()!;
    const m = n.move;
    if (m?.ours) {
      const key = cardKey(m.from, m.to);
      if (!seen.has(key)) {
        seen.add(key);
        out.total++;
        if (!isNew(cards.get(key))) out.studied++;
        if (played.has(key)) out.played++;
      }
    }
    for (const c of n.children) stack.push(c);
  }
  return out;
}
