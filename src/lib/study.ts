// Qué toca repasar y en qué orden.
// Una tarjeta es una posición donde mueve el dueño y el libro tiene su jugada.
// Se recorre el árbol por líneas (profundidad primero) sin pasar de la
// profundidad máxima: primero lo que toca repasar hoy, después lo nuevo.

import { isDue, isNew, REINFORCE_STREAK, type CardRow } from './srs';
import { moveNumber, type Tree, type TreeNode } from './tree';

export type Status = 'due' | 'new' | 'later';

export interface Plan {
  /** Posiciones con tarjeta, en orden de líneas, con su estado. */
  order: { node: TreeNode; status: Status; due?: number }[];
  statusOf: Map<string, Status>; // por id de nodo
  /** Ids de nodos cuyo subárbol tiene algo pendiente (due o new). */
  pendingBelow: Set<string>;
  /** Posiciones ya vistas pero con menos de REINFORCE_STREAK aciertos seguidos: se juegan a mano. */
  weak: Set<string>;
}

export interface PlanOptions {
  /** Profundidad máxima en jugadas completas (8 = hasta la jugada 8). */
  maxDepth: number;
  now: Date;
}

/** El nodo donde se despliega una posición (las transposiciones apuntan a él). */
export const canonical = (tree: Tree, n: TreeNode) => (n.transposedTo !== undefined ? tree.byId.get(n.transposedTo)! : n);

const isCard = (n: TreeNode) => !n.transposedTo && n.children.some((c) => c.move!.ours);
const depthOf = (tree: Tree, n: TreeNode) => moveNumber(n.ply + 1, tree.blackStarts).number;

export function buildPlan(tree: Tree, cards: Map<string, CardRow>, opts: PlanOptions): Plan {
  const order: Plan['order'] = [];
  const statusOf = new Map<string, Status>();
  const weak = new Set<string>();
  const stack = [tree.root];
  while (stack.length) {
    const n = stack.pop()!;
    if (n.transposedTo) continue;
    if (isCard(n) && depthOf(tree, n) <= opts.maxDepth) {
      const c = cards.get(n.epd);
      const status: Status = isNew(c) ? 'new' : isDue(c, opts.now) ? 'due' : 'later';
      const due = c && !isNew(c) ? new Date(c.fsrs ? c.fsrs.due : c.due!).getTime() : undefined;
      order.push({ node: n, status, due });
      statusOf.set(n.id, status);
      if (status === 'later' && (c?.streak ?? 0) < REINFORCE_STREAK) weak.add(n.id);
    }
    for (let i = n.children.length - 1; i >= 0; i--) stack.push(n.children[i]);
  }

  // Marca hacia arriba los nodos con algo pendiente debajo.
  const pendingBelow = new Set<string>();
  for (const { node, status } of order) {
    if (status === 'later') continue;
    for (let id = node.id; ; id = id.split(' ').slice(0, -1).join(' ')) {
      if (pendingBelow.has(id)) break;
      pendingBelow.add(id);
      if (!id) break;
    }
  }
  return { order, statusOf, pendingBelow, weak };
}

/** Siguiente posición a repasar: la primera que toca hoy; si no hay, la primera nueva. */
export function nextTarget(plan: Plan): TreeNode | undefined {
  return (plan.order.find((o) => o.status === 'due') ?? plan.order.find((o) => o.status === 'new'))?.node;
}

/**
 * Si no toca nada hoy: la que antes vaya a tocar, para poder repasar sin
 * parar (antes de un torneo, por ejemplo).
 */
export function reviewAhead(plan: Plan): { node: TreeNode; due: number } | undefined {
  let best: { node: TreeNode; due: number } | undefined;
  for (const o of plan.order) if (o.status === 'later' && o.due !== undefined && (!best || o.due < best.due)) best = { node: o.node, due: o.due };
  return best;
}

/**
 * Tras una jugada, por dónde sigue la línea: la primera continuación con algo
 * pendiente debajo. undefined = la línea se acaba aquí.
 */
export function continueLine(tree: Tree, plan: Plan, at: TreeNode): TreeNode | undefined {
  const base = canonical(tree, at);
  return base.children.find((c) => plan.pendingBelow.has(canonical(tree, c).id));
}

export interface Counts { due: number; fresh: number; later: number }
export function counts(plan: Plan): Counts {
  const c = { due: 0, fresh: 0, later: 0 };
  for (const o of plan.order) {
    if (o.status === 'due') c.due++;
    else if (o.status === 'new') c.fresh++;
    else c.later++;
  }
  return c;
}
