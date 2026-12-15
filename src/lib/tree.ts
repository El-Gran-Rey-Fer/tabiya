// Árbol del repertorio para mostrarlo como en ChessTempo.
// El repertorio es un grafo (las transposiciones unen ramas). Para pintarlo se
// recorre en profundidad desde la raíz: la primera vez que se llega a una
// posición se despliega; las siguientes quedan marcadas como transposición
// y apuntan a la primera, para no repetir la misma continuación.

import type { RepMove, Repertoire } from './repertoire';
import { fmtSan } from './notation';

export interface TreeNode {
  /** Camino desde la raíz: jugadas UCI separadas por espacios ("" = raíz). */
  id: string;
  epd: string;
  move?: RepMove;
  /** Medio movimiento desde la raíz (1 = primera jugada). */
  ply: number;
  children: TreeNode[];
  /** Si es una transposición: id del nodo donde se despliega esa posición. */
  transposedTo?: string;
}

export interface Tree {
  root: TreeNode;
  byId: Map<string, TreeNode>;
  /** EPD -> id del nodo donde se despliega (el primero que se visita). */
  canonical: Map<string, string>;
  /** true si en la raíz mueven negras. */
  blackStarts: boolean;
}

export function buildTree(rep: Repertoire): Tree {
  const byId = new Map<string, TreeNode>();
  const canonical = new Map<string, string>();
  const root: TreeNode = { id: '', epd: rep.root, ply: 0, children: [] };
  byId.set('', root);
  canonical.set(rep.root, '');

  // Recorrido iterativo en profundidad (los repertorios pueden ser muy hondos).
  // La posición se reclama al VISITAR el nodo, no al crearlo: así la despliega la primera
  // línea que llega a ella en el orden del árbol (la principal), y las transposiciones quedan
  // siempre en líneas posteriores, apuntando hacia arriba. Si se reclamara al crear los hijos,
  // una jugada secundaria podría quedarse con una posición a la que llega después la principal.
  const stack: TreeNode[] = [root];
  while (stack.length) {
    const node = stack.pop()!;
    if (node !== root) {
      const seen = canonical.get(node.epd);
      if (seen !== undefined) {
        node.transposedTo = seen;
        continue;
      }
      canonical.set(node.epd, node.id);
    }
    const moves = rep.moves.get(node.epd) ?? [];
    for (const move of moves) {
      const id = node.id ? `${node.id} ${move.uci}` : move.uci;
      const child: TreeNode = { id, epd: move.to, move, ply: node.ply + 1, children: [] };
      node.children.push(child);
      byId.set(id, child);
    }
    // Se apilan al revés para visitar en el orden del PGN.
    for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
  }
  return { root, byId, canonical, blackStarts: rep.root.split(' ')[1] === 'b' };
}

/** Número de jugada y si la juegan las blancas. */
export function moveNumber(ply: number, blackStarts: boolean) {
  const p = ply + (blackStarts ? 1 : 0); // medio movimiento contado desde 1.e4
  return { number: Math.ceil(p / 2), white: p % 2 === 1 };
}

/** Tramo que se pinta en una línea: desde un nodo, mientras no haya bifurcación. */
export function segment(start: TreeNode): TreeNode[] {
  const out = [start];
  let last = start;
  while (last.children.length === 1 && !last.transposedTo) {
    last = last.children[0];
    out.push(last);
  }
  return out;
}

/** Jugadas desde la raíz hasta un nodo. */
export function pathTo(tree: Tree, id: string): TreeNode[] {
  if (!id) return [];
  const ucis = id.split(' ');
  return ucis.map((_, i) => tree.byId.get(ucis.slice(0, i + 1).join(' '))!);
}

/** Clave de una jugada del grafo, para marcar las provisionales. */
export const moveKey = (m: { from: string; uci: string }) => `${m.from} ${m.uci}`;

/** Clases CSS de una jugada en el árbol y en el panel. */
export function moveClass(n: TreeNode, current: string, pending?: Set<string>) {
  let c = `tree-move ${n.move!.ours ? 'ours' : 'theirs'}`;
  if (pending?.has(moveKey(n.move!))) c += ' pending';
  if (n.id === current) c += ' current';
  return c;
}

/** Línea de un nodo en texto: "1.e4 c5 2.d4 cxd4". */
export function lineText(tree: Tree, id: string): string {
  return pathTo(tree, id).map((n, i) => {
    const { number, white } = moveNumber(n.ply, tree.blackStarts);
    return (white ? `${number}.` : i === 0 ? `${number}...` : '') + fmtSan(n.move!.san);
  }).join(' ');
}

/** Jugada con su número: "4.Cg5" o "4...Cf6". */
export function moveLabel(tree: Tree, id: string): string {
  const n = tree.byId.get(id);
  if (!n?.move) return '';
  const { number, white } = moveNumber(n.ply, tree.blackStarts);
  return `${number}${white ? '.' : '...'}${fmtSan(n.move.san)}`;
}

/**
 * Inicio de la rama de una jugada: ella misma o su ancestro más cercano que sea hija de un padre con 2 o más hijos.
 * Sin bifurcaciones en el camino, la primera jugada. En la raíz, undefined.
 */
export function branchStartId(tree: Tree, nodeId: string): string | undefined {
  if (!nodeId) return undefined;
  const ucis = nodeId.split(' ');
  for (let k = ucis.length; k >= 1; k--) {
    const parent = tree.byId.get(ucis.slice(0, k - 1).join(' '));
    if (k === 1 || (parent && parent.children.length >= 2)) return ucis.slice(0, k).join(' ');
  }
  return undefined;
}

/** Cuánto hay que mover el scroll interno de una caja para que `item` quede a la vista (0 si ya se ve). */
export function scrollDelta(box: { top: number; bottom: number }, item: { top: number; bottom: number }): number {
  if (item.top < box.top) return item.top - box.top;
  if (item.bottom > box.bottom) return item.bottom - box.bottom;
  return 0;
}

/** ¿Está la jugada actual en el camino (o es) el bloque que empieza en `blockStartId`? Los ids son jugadas unidas por espacio. */
export function isOnPath(blockStartId: string, current: string): boolean {
  return current === blockStartId || current.startsWith(blockStartId + ' ');
}
