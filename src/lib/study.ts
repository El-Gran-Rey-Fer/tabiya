// Qué toca repasar y en qué orden.
// Una tarjeta es una posición donde mueve el dueño y el libro tiene su jugada.
// Se recorre el árbol por líneas (profundidad primero) sin pasar de la
// profundidad máxima: primero lo que toca repasar hoy, después lo nuevo.

import { isDue, isLearned, isNew, type CardRow } from './srs';
import { moveNumber, type Tree, type TreeNode } from './tree';

export type Status = 'due' | 'new' | 'later';

export interface Plan {
  /** Posiciones con tarjeta, en orden de líneas, con su estado. */
  order: { node: TreeNode; status: Status; due?: number; learned: boolean }[];
  statusOf: Map<string, Status>; // por id de nodo
  /** Ids de nodos cuyo subárbol tiene algo pendiente (due o new). */
  pendingBelow: Set<string>;
  /** Posiciones ya vistas pero aún no aprendidas (ver isLearned): se juegan a mano. */
  weak: Set<string>;
}

export interface PlanOptions {
  /** Profundidad máxima en jugadas completas (8 = hasta la jugada 8). Con rama, cuenta desde su primera jugada. */
  maxDepth: number;
  now: Date;
  /** Entrenar solo una rama: id del nodo donde empieza (las posiciones de debajo, incluida esa). */
  branch?: string;
}

/** El nodo donde se despliega una posición (las transposiciones apuntan a él). */
export const canonical = (tree: Tree, n: TreeNode) => (n.transposedTo !== undefined ? tree.byId.get(n.transposedTo)! : n);

const isCard = (n: TreeNode) => !n.transposedTo && n.children.some((c) => c.move!.ours);
const depthOf = (tree: Tree, n: TreeNode) => moveNumber(n.ply + 1, tree.blackStarts).number;

/** Profundidad absoluta para una rama: su primera jugada propia + X - 1 (X = 8: ocho jugadas desde ahí). */
export function branchMaxDepth(tree: Tree, branchId: string | undefined, maxDepth: number) {
  if (!branchId) return maxDepth;
  const start = tree.byId.get(branchId);
  return start ? depthOf(tree, start) + maxDepth - 1 : maxDepth;
}

export function buildPlan(tree: Tree, cards: Map<string, CardRow>, opts: PlanOptions): Plan {
  const order: Plan['order'] = [];
  const statusOf = new Map<string, Status>();
  const weak = new Set<string>();
  const start = opts.branch ? canonical(tree, tree.byId.get(opts.branch) ?? tree.root) : tree.root;
  const maxDepth = branchMaxDepth(tree, opts.branch, opts.maxDepth);
  const stack = [start];
  while (stack.length) {
    const n = stack.pop()!;
    if (n.transposedTo) continue;
    if (isCard(n) && depthOf(tree, n) <= maxDepth) {
      const c = cards.get(n.epd);
      const status: Status = isNew(c) ? 'new' : isDue(c, opts.now) ? 'due' : 'later';
      const due = c && !isNew(c) ? new Date(c.fsrs ? c.fsrs.due : c.due!).getTime() : undefined;
      order.push({ node: n, status, due, learned: isLearned(c) });
      statusOf.set(n.id, status);
      if (status === 'later' && !isLearned(c)) weak.add(n.id);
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

/** Contadores: por repasar hoy, y el total repartido en aprendidas, aprendiendo y sin ver. */
export interface Counts { due: number; learned: number; learning: number; unseen: number }
export function counts(plan: Plan): Counts {
  const c = { due: 0, learned: 0, learning: 0, unseen: 0 };
  for (const o of plan.order) {
    if (o.status === 'due') c.due++;
    if (o.status === 'new') c.unseen++;
    else if (o.learned) c.learned++;
    else c.learning++;
  }
  return c;
}
