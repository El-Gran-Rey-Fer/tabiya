// Árbol de calor: el árbol del repertorio con, en cada posición, cuántas partidas que se salieron del libro
// pasaron por ella (lo calcula el servidor). Solo se dibujan las posiciones con partidas y los hijos de más
// a menos partidas. Las transposiciones no se repiten: cuentan en la posición donde se despliegan.
import type { Tree, TreeNode } from './tree';

export interface HeatNode { id: string; epd: string; ply: number; san: string; n: number; open: boolean; children: HeatNode[] }

/**
 * `counts`: partidas por posición (EPD). `maxDepth`: hasta qué profundidad se dibuja (Infinity: toda).
 * Se abren por defecto el primer nivel y, de ahí hacia abajo, el hijo con más partidas de cada nodo abierto.
 */
export function heatTree(tree: Tree, counts: Map<string, number>, maxDepth = Infinity): HeatNode[] {
  const build = (node: TreeNode, depth: number): HeatNode[] => {
    if (depth > maxDepth) return [];
    const out: HeatNode[] = [];
    for (const c of node.children) {
      if (c.transposedTo !== undefined || !c.move) continue;
      const n = counts.get(c.epd) ?? 0;
      if (n <= 0) continue;
      out.push({ id: c.id, epd: c.epd, ply: c.ply, san: c.move.san, n, open: false, children: build(c, depth + 1) });
    }
    return out.sort((a, b) => b.n - a.n);
  };
  const roots = build(tree.root, 1);
  const open = (nodes: HeatNode[], first: boolean) => {
    nodes.forEach((x, i) => { if (first || i === 0) { x.open = x.children.length > 0; open(x.children, false); } });
  };
  open(roots, true);
  return roots;
}

/** El mayor número de partidas de un nodo (para la escala de color). */
export function heatMax(nodes: HeatNode[]): number {
  return nodes.reduce((m, x) => Math.max(m, x.n, heatMax(x.children)), 0);
}
