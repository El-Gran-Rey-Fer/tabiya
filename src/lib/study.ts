// Qué toca repasar y en qué orden.
// Una tarjeta es una jugada tuya en una posición (común a todos tus repertorios
// que la tienen). Una posición se pregunta si toca alguna de sus jugadas.
// Se recorre el árbol por líneas (profundidad primero) sin pasar de la
// profundidad máxima: primero lo que toca repasar hoy, después lo nuevo.

import { cardKey, dueOf, isDue, isLearned, isNew, MANUAL_FIRST_SUCCESSES, postponed, recentlyCorrect, type CardRow } from './srs';
import { moveNumber, pathTo, type Tree, type TreeNode } from './tree';
import { shareOf, type ExplorerData } from './explorer';

export type Status = 'due' | 'new' | 'later';

export interface Plan {
  /** Posiciones con tarjeta, en orden de líneas, con su estado. */
  order: { node: TreeNode; status: Status; due?: number; learned: boolean; failed: boolean; important?: boolean }[];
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
  /** Con orden por frecuencia: con qué frecuencia se llega a cada nodo (ver reachOf). */
  reach?: Map<string, number>;
  /** Con ⭐: posiciones hacia lo importante, que van primero (ver marksOf). */
  toward?: Set<string>;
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
  /** Sesión de hoy: solo se piden estas posiciones (EPD), toquen o no; el resto cuenta como "más adelante". */
  list?: Set<string>;
  /** Frecuencia con la que se llega a cada nodo (reachOf). Sin ella, todo como si fuera 1. */
  reach?: Map<string, number>;
  /** Lo nuevo, de lo más frecuente a lo menos (necesita `reach`); si no, en el orden del libro. */
  byFrequency?: boolean;
  /** Fracción mínima (0,01 = 1 %): las posiciones a las que se llega menos no entran. Con rama, se cuenta sobre la rama (ella vale 1). */
  minShare?: number;
  /** ⭐ y sin estudiar (marksOf). Sin ellas, todo cuenta igual. */
  marks?: Marks;
  /** Solo lo importante: la línea hasta cada ⭐ y lo que cuelga de ella. */
  onlyImportant?: boolean;
}

/**
 * Marcas del árbol, ya heredadas hacia abajo (por nodo donde se despliega cada posición):
 * - noStudy: posiciones que cuelgan de una jugada "sin estudiar".
 * - toward: posiciones que cuelgan de una ⭐ o que están en el camino hacia una (hay que jugarlas
 *   para llegar), salvo lo que no se estudia.
 */
export interface Marks { toward: Set<string>; noStudy: Set<string>; any: boolean
  /** Solo lo que cuelga de una ⭐ (sin el camino hasta ella): lo que se subraya en el árbol. */
  important: Set<string> }

export function marksOf(tree: Tree): Marks {
  const canon = (n: TreeNode) => n.transposedTo ?? n.id;
  const parentOf = (n: TreeNode) => tree.byId.get(n.id.split(' ').slice(0, -1).join(' '))!;
  // Se hereda hacia abajo; con transposiciones, se repite hasta que no cambia.
  const inherited = (flag: (n: TreeNode) => boolean) => {
    const set = new Set<string>();
    for (let pass = 0; pass < 20; pass++) {
      let changed = false;
      for (const n of tree.byId.values()) {
        if (n.id === '') continue;
        if ((flag(n) || set.has(canon(parentOf(n)))) && !set.has(canon(n))) { set.add(canon(n)); changed = true; }
      }
      if (!changed) break;
    }
    return set;
  };
  const noStudy = inherited((n) => !!n.move!.noStudy);
  const toward = inherited((n) => !!n.move!.important);
  const important = new Set([...toward].filter((id) => !noStudy.has(id)));
  // El camino hasta cada ⭐.
  for (const n of tree.byId.values()) {
    if (!n.move?.important || noStudy.has(canon(n))) continue; // una ⭐ dentro de lo que no se estudia no cuenta
    for (let p = parentOf(n); ; p = parentOf(p)) { toward.add(canon(p)); if (p.id === '') break; }
  }
  for (const id of noStudy) toward.delete(id);
  let any = false;
  for (const n of tree.byId.values()) if (n.move?.important) { any = true; break; }
  return { toward, noStudy, any, important };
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
  // En una rama, la frecuencia se cuenta sobre la rama: la propia rama vale 1.
  const branchReach = (opts.branch !== undefined && opts.reach?.get(canonical(tree, first).id)) || 1;
  // Cada entrada lleva el camino por el que se ha llegado (ids desde la raíz).
  // En una transposición se sigue por la posición donde se despliega, pero
  // conservando el camino propio: así una rama sigue a través de ella.
  // Con rama, se parte de la raíz y del camino hasta la rama solo se sigue ese camino (sus tarjetas se estudian,
  // sin limitar por la profundidad de la rama): hay que saber llegar. Debajo de la rama, todo como siempre.
  const pathIds = new Set(['', ...pathTo(tree, first.id).map((x) => x.id)]);
  const stack: { n: TreeNode; route: string[] }[] = [{ n: tree.root, route: [] }];
  while (stack.length) {
    const { n: at, route } = stack.pop()!;
    const n = canonical(tree, at);
    if (visited.has(n.id)) continue;
    visited.add(n.id);
    routeOf.set(n.id, route);
    const often = !opts.minShare || (opts.reach?.get(n.id) ?? 1) / branchReach >= opts.minShare;
    if (isCard(n) && depthOf(tree, n) <= maxDepth && often) {
      // Cada jugada tuya en esta posición tiene su tarjeta; la posición toma lo más urgente.
      let due: number | undefined;
      let learned = true, failed = false;
      let pick: { id: string; rank: number } | undefined;
      const statuses: Status[] = [];
      let anyWeak = false;
      let important = false;
      // Las jugadas tuyas de aquí que se piden en este modo.
      const asked = n.children.filter((child) => {
        if (!child.move!.ours) return false;
        // En el camino hasta la rama, solo la jugada que lleva a ella (las otras son de otras ramas).
        if (pathIds.has(n.id) && n.id !== first.id && !pathIds.has(child.id)) return false;
        // Sin estudiar, o fuera de lo importante cuando solo se estudia eso: esta jugada no se pide.
        const target = canonical(tree, child).id;
        return !opts.marks?.noStudy.has(target) && (!opts.onlyImportant || !!opts.marks?.toward.has(target));
      });
      // Vale cualquiera: si otra de ellas ya te la sabes o la acabas de acertar, esta no se pide a mano.
      const known = new Set(asked.filter((x) => {
        const c = cards.get(cardKey(n.epd, x.move!.to));
        return isLearned(c) || recentlyCorrect(c, opts.now);
      }).map((x) => x.id));
      for (const child of asked) {
        const target = canonical(tree, child).id;
        important ||= !!opts.marks?.toward.has(target);
        const c = cards.get(cardKey(n.epd, child.move!.to));
        const real: Status = isNew(c) ? 'new' : isDue(c, opts.now) ? 'due' : 'later';
        const listed = !!opts.list?.has(n.epd);
        const status: Status = opts.list ? (listed ? 'due' : 'later') : opts.only && real !== opts.only ? 'later' : real;
        // A mano: siempre hasta los primeros aciertos; luego, si no está aprendida y no la acertaste hace poco.
        // Una nueva nunca se pide a mano sin haberla visto con la flecha.
        const firstTimes = (c?.successes ?? 0) < MANUAL_FIRST_SUCCESSES;
        const otherKnown = known.size > (known.has(child.id) ? 1 : 0);
        const weakMove = !opts.list && status === 'later' && !isNew(c) && !otherKnown && (firstTimes || (!isLearned(c) && !recentlyCorrect(c, opts.now)));
        moveInfo.set(child.id, { status, weak: weakMove, learned: isLearned(c), card: c });
        statuses.push(status);
        anyWeak ||= weakMove;
        if (c && !isNew(c)) { const d = dueOf(c).getTime(); if (due === undefined || d < due) due = d; }
        learned &&= isLearned(c);
        failed ||= (c?.failures ?? 0) > 0;
        // En la sesión, entre varias jugadas tuyas manda la que de verdad toca.
        const rank = listed ? (real === 'due' ? 0 : real === 'later' ? 0.5 : 0.7) : status === 'due' ? 0 : status === 'new' ? 1 : weakMove ? 2 : 3;
        if (rank < 3 && (!pick || rank < pick.rank)) pick = { id: child.id, rank };
      }
      if (statuses.length) {
        const status: Status = statuses.includes('due') ? 'due' : statuses.includes('new') ? 'new' : 'later';
        order.push({ node: n, status, due, learned, failed, important });
        statusOf.set(n.id, status);
        if (pick) pendingMove.set(n.id, pick.id);
        if (status === 'later' && anyWeak) weak.add(n.id);
      }
    }
    const onPath = pathIds.has(n.id) && n.id !== first.id;
    for (let i = n.children.length - 1; i >= 0; i--) {
      if (onPath && !pathIds.has(n.children[i].id)) continue;
      stack.push({ n: n.children[i], route: [...route, n.children[i].id] });
    }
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
  return { order, statusOf, pendingBelow, weak, routeOf, moveInfo, pendingMove, reach: opts.byFrequency ? opts.reach : undefined,
    toward: opts.marks?.any && !opts.onlyImportant ? opts.marks.toward : undefined };
}

/**
 * Vale cualquiera: al acertar `move` (desde `n`), tus otras jugadas de la posición que hay que
 * aplazar hasta `until`, ya aplazadas. Solo entre las que pide el plan (`plan.moveInfo`): entrenando
 * una rama o solo lo importante, una jugada de fuera de lo que entrenas no cuenta por las de dentro.
 */
export function postponedOthers(plan: Plan, n: TreeNode, move: TreeNode, cards: Map<string, CardRow>, until: string): CardRow[] {
  if (!plan.moveInfo.has(move.id)) return [];
  return n.children
    .filter((o) => o.id !== move.id && o.move!.ours && plan.moveInfo.has(o.id))
    .flatMap((o) => postponed(cards.get(cardKey(n.epd, o.move!.to)), until) ?? []);
}

/** El elemento con más frecuencia (el primero si empatan o no hay datos). */
function mostFrequent<T>(items: T[], reachOf: (x: T) => number | undefined): T | undefined {
  let best: T | undefined, bestR = -1;
  for (const x of items) { const r = reachOf(x) ?? 1; if (r > bestR) { best = x; bestR = r; } }
  return best;
}

/**
 * Con qué frecuencia se llega a cada posición del árbol: el producto de los
 * porcentajes de Lichess de las jugadas del rival por el camino (las tuyas
 * cuentan entero: las eliges tú). Sin datos suficientes en una posición, se
 * hereda la de la anterior. Una posición a la que se llega por varios caminos
 * (transposición) toma el más frecuente. Clave: id del nodo.
 *
 * Se cuenta sobre las partidas que llegan a tu repertorio: el tronco (lo que
 * es común a todas sus líneas, p. ej. hasta 5...a6 en una Najdorf) vale 1. Así
 * "6.Ag5: 24 %" es el 24 % de tus Najdorf, no de todas tus partidas con negras.
 */
export function reachOf(tree: Tree, dataOf: (epd: string) => ExplorerData | undefined): Map<string, number> {
  const own = new Map<string, number>();
  const viaTransposition = new Map<string, number>(); // nodo donde se despliega → mejor frecuencia por otro camino
  const eff = (n: TreeNode) => Math.max(own.get(n.id) ?? 0, viaTransposition.get(n.id) ?? 0);
  // Una transposición puede subir la frecuencia de todo lo que cuelga de su posición: se repite hasta que no cambia.
  for (let pass = 0; pass < 6; pass++) {
    own.set('', 1);
    const stack: TreeNode[] = [tree.root];
    while (stack.length) {
      const n = stack.pop()!;
      const r = eff(n);
      for (const c of n.children) {
        const share = c.move!.ours ? 1 : shareOf(dataOf(c.move!.from), c.move!.san) ?? 1;
        own.set(c.id, r * share);
        stack.push(c);
      }
    }
    let changed = false;
    for (const n of tree.byId.values()) {
      if (n.transposedTo === undefined) continue;
      const r = own.get(n.id) ?? 0;
      if (r > (viaTransposition.get(n.transposedTo) ?? 0) + 1e-12) { viaTransposition.set(n.transposedTo, r); changed = true; }
    }
    if (!changed) break;
  }
  // Fin del tronco: hasta la primera posición con más de una jugada en el libro.
  let trunk = tree.root;
  for (let i = 0; i < 200; i++) {
    const base = canonical(tree, trunk);
    if (base.children.length !== 1) break;
    trunk = base.children[0];
  }
  const base = eff(canonical(tree, trunk)) || 1;
  const out = new Map<string, number>();
  for (const n of tree.byId.values()) out.set(n.id, Math.min(1, eff(n) / base));
  return out;
}

/** Primera nueva: antes las que ya has fallado (p. ej. donde te saliste en una partida). */
export function firstNew(plan: Plan): TreeNode | undefined {
  const all = plan.order.filter((o) => o.status === 'new');
  // Lo importante (⭐) primero.
  const fresh = plan.toward && all.some((o) => o.important) ? all.filter((o) => o.important) : all;
  const failed = fresh.filter((o) => o.failed);
  const pool = failed.length ? failed : fresh;
  // Por frecuencia: la línea nueva a la que más se llega. Desde ahí se completa entera (continueLine).
  if (plan.reach) return mostFrequent(pool, (o) => plan.reach!.get(o.node.id))?.node;
  return pool[0]?.node;
}

/** Siguiente posición a repasar: la primera que toca hoy; si no hay, la primera nueva. */
export function nextTarget(plan: Plan): TreeNode | undefined {
  return (plan.toward ? plan.order.find((o) => o.status === 'due' && o.important) : undefined)?.node
    ?? plan.order.find((o) => o.status === 'due')?.node ?? firstNew(plan);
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
  const pending = base.children.filter((c) => plan.pendingBelow.has(canonical(tree, c).id));
  // Con ⭐: por lo importante antes que por lo demás.
  const toImportant = plan.toward ? pending.filter((c) => plan.toward!.has(canonical(tree, c).id)) : [];
  const next = toImportant.length ? toImportant : pending;
  // Por frecuencia: por la respuesta más habitual del rival.
  return plan.reach ? mostFrequent(next, (c) => plan.reach!.get(c.id)) : next[0];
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
