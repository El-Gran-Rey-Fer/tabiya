// Qué toca repasar y en qué orden.
// Una tarjeta es una jugada tuya en una posición (común a todos tus repertorios
// que la tienen). Una posición se pregunta si toca alguna de sus jugadas.
// Se recorre el árbol por líneas (profundidad primero) sin pasar de la
// profundidad máxima: primero lo que toca repasar hoy, después lo nuevo.

import { cardKey, isDue, isLearned, isNew, MANUAL_FIRST_SUCCESSES, recentlyCorrect, type CardRow } from './srs';
import { moveNumber, pathTo, type Tree, type TreeNode } from './tree';

export type Status = 'due' | 'new' | 'later';

export interface Plan {
  /** Posiciones con tarjeta, en orden de líneas, con su estado. */
  order: { node: TreeNode; status: Status; due?: number; learned: boolean; failed: boolean }[];
  statusOf: Map<string, Status>; // por id de nodo
  /** Ids de nodos cuyo subárbol tiene algo pendiente (due o new). */
  pendingBelow: Set<string>;
  /** Posiciones que se juegan a mano al pasar por ellas: las primeras veces, y luego las no aprendidas no acertadas hace poco. */
  weak: Set<string>;
  /** Camino (ids desde la raíz) por el que se llega a cada posición del plan; atraviesa transposiciones. */
  routeOf: Map<string, string[]>;
  /** Estado de cada jugada tuya (por id del nodo al que lleva). */
  moveInfo: Map<string, MoveInfo>;
  /** En cada posición del plan, la jugada tuya que toca: la que vence, si no la nueva, si no la que aún afianzas. */
  pendingMove: Map<string, string>;
}

export interface MoveInfo { status: Status; weak: boolean; learned: boolean; card: CardRow | undefined }

export interface PlanOptions {
  /** Profundidad máxima en jugadas completas (8 = hasta la jugada 8). Con rama, cuenta desde su primera jugada. */
  maxDepth: number;
  now: Date;
  /** Entrenar solo una rama: id del nodo donde empieza (las posiciones de debajo, incluida esa). */
  branch?: string;
  /** Solo lo que toca hoy, o solo lo nuevo: lo demás cuenta como "más adelante" (no se pide ni alarga la línea). */
  only?: 'due' | 'new';
}

/** El nodo donde se despliega una posición (las transposiciones apuntan a él). */
export const canonical = (tree: Tree, n: TreeNode) => (n.transposedTo !== undefined ? tree.byId.get(n.transposedTo)! : n);

const isCard = (n: TreeNode) => !n.transposedTo && n.children.some((c) => c.move!.ours);
const depthOf = (tree: Tree, n: TreeNode) => moveNumber(n.ply + 1, tree.blackStarts).number;

/** Profundidad absoluta para una rama: su primera jugada propia + X - 1 (X = 8: ocho jugadas desde ahí). */
export function branchMaxDepth(tree: Tree, branchId: string | undefined, maxDepth: number) {
  if (maxDepth <= 0) return Infinity; // 0 = hasta el final de cada línea
  if (!branchId) return maxDepth;
  const start = tree.byId.get(branchId);
  return start ? depthOf(tree, start) + maxDepth - 1 : maxDepth;
}

export function buildPlan(tree: Tree, cards: Map<string, CardRow>, opts: PlanOptions): Plan {
  const order: Plan['order'] = [];
  const statusOf = new Map<string, Status>();
  const weak = new Set<string>();
  const routeOf = new Map<string, string[]>();
  const moveInfo = new Map<string, MoveInfo>();
  const pendingMove = new Map<string, string>();
  const visited = new Set<string>();
  const first = opts.branch ? tree.byId.get(opts.branch) ?? tree.root : tree.root;
  const maxDepth = branchMaxDepth(tree, opts.branch, opts.maxDepth);
  // Cada entrada lleva el camino por el que se ha llegado (ids desde la raíz).
  // En una transposición se sigue por la posición donde se despliega, pero
  // conservando el camino propio: así una rama sigue a través de ella.
  const stack: { n: TreeNode; route: string[] }[] = [{ n: first, route: pathTo(tree, first.id).map((x) => x.id) }];
  while (stack.length) {
    const { n: at, route } = stack.pop()!;
    const n = canonical(tree, at);
    if (visited.has(n.id)) continue;
    visited.add(n.id);
    routeOf.set(n.id, route);
    if (isCard(n) && depthOf(tree, n) <= maxDepth) {
      // Cada jugada tuya en esta posición tiene su tarjeta; la posición toma lo más urgente.
      let due: number | undefined;
      let learned = true, failed = false;
      let pick: { id: string; rank: number } | undefined;
      const statuses: Status[] = [];
      let anyWeak = false;
      for (const child of n.children) {
        if (!child.move!.ours) continue;
        const c = cards.get(cardKey(n.epd, child.move!.to));
        const real: Status = isNew(c) ? 'new' : isDue(c, opts.now) ? 'due' : 'later';
        const status: Status = opts.only && real !== opts.only ? 'later' : real;
        // A mano: siempre hasta los primeros aciertos; luego, si no está aprendida y no la acertaste hace poco.
        // Una nueva nunca se pide a mano sin haberla visto con la flecha.
        const firstTimes = (c?.successes ?? 0) < MANUAL_FIRST_SUCCESSES;
        const weakMove = status === 'later' && !isNew(c) && (firstTimes || (!isLearned(c) && !recentlyCorrect(c, opts.now)));
        moveInfo.set(child.id, { status, weak: weakMove, learned: isLearned(c), card: c });
        statuses.push(status);
        anyWeak ||= weakMove;
        if (c && !isNew(c)) { const d = new Date(c.fsrs ? c.fsrs.due : c.due!).getTime(); if (due === undefined || d < due) due = d; }
        learned &&= isLearned(c);
        failed ||= (c?.failures ?? 0) > 0;
        const rank = status === 'due' ? 0 : status === 'new' ? 1 : weakMove ? 2 : 3;
        if (rank < 3 && (!pick || rank < pick.rank)) pick = { id: child.id, rank };
      }
      const status: Status = statuses.includes('due') ? 'due' : statuses.includes('new') ? 'new' : 'later';
      order.push({ node: n, status, due, learned, failed });
      statusOf.set(n.id, status);
      if (pick) pendingMove.set(n.id, pick.id);
      if (status === 'later' && anyWeak) weak.add(n.id);
    }
    for (let i = n.children.length - 1; i >= 0; i--) stack.push({ n: n.children[i], route: [...route, n.children[i].id] });
  }

  // Marca los nodos con algo pendiente debajo, por el camino por el que se llega.
  const pendingBelow = new Set<string>(['']);
  for (const { node, status } of order) {
    if (status === 'later') continue;
    pendingBelow.add(node.id);
    for (const id of routeOf.get(node.id) ?? []) {
      pendingBelow.add(id);
      pendingBelow.add(canonical(tree, tree.byId.get(id)!).id);
    }
  }
  if (!order.some((o) => o.status !== 'later')) pendingBelow.delete('');
  return { order, statusOf, pendingBelow, weak, routeOf, moveInfo, pendingMove };
}

/** Primera nueva: antes las que ya has fallado (p. ej. donde te saliste en una partida). */
export function firstNew(plan: Plan): TreeNode | undefined {
  return (plan.order.find((o) => o.status === 'new' && o.failed) ?? plan.order.find((o) => o.status === 'new'))?.node;
}

/** Siguiente posición a repasar: la primera que toca hoy; si no hay, la primera nueva. */
export function nextTarget(plan: Plan): TreeNode | undefined {
  return plan.order.find((o) => o.status === 'due')?.node ?? firstNew(plan);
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
  // Por jugadas tuyas (como el total de cada repertorio), no por posiciones.
  const c = { due: 0, learned: 0, learning: 0, unseen: 0 };
  for (const m of plan.moveInfo.values()) {
    if (m.status === 'due') c.due++;
    if (m.status === 'new') c.unseen++;
    else if (m.learned) c.learned++;
    else c.learning++;
  }
  return c;
}

/**
 * Pausa antes de cada jugada automática camino de la posición que toca: cuanto
 * más lejos queda, más rápido (no hace falta ver despacio 15 jugadas que ya
 * conoces), y las últimas a ritmo normal para situarte.
 * remaining = jugadas que quedan del camino después de esta.
 */
export const STEP_NORMAL_MS = 450;
export const STEP_FAST_MS = 110;
const NEAR = 3;
export function stepDelay(remaining: number): number {
  if (remaining <= NEAR) return STEP_NORMAL_MS;
  return Math.max(STEP_FAST_MS, STEP_NORMAL_MS - (remaining - NEAR) * 60);
}
