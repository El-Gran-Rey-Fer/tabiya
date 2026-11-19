import { t } from '../i18n';
// Exportar un repertorio a PGN con variantes.
// Se recorre el mismo árbol que se pinta: cada posición se despliega una sola
// vez y en las transposiciones se escribe la jugada sin repetir lo que sigue.
// Al volver a importar el PGN la continuación se recupera igual, porque el
// repertorio une las posiciones por su EPD.

import { ChildNode, makePgn, Node, type PgnNodeData } from 'chessops/pgn';
import type { Repertoire } from './repertoire';
import { buildTree, type TreeNode } from './tree';

const START_EPD = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';

export function exportPgn(rep: Repertoire, name: string): string {
  const tree = buildTree(rep);
  const moves = new Node<PgnNodeData>();
  // Recorrido iterativo: un repertorio puede ser más hondo que la pila de llamadas.
  const stack: [TreeNode, Node<PgnNodeData>][] = [[tree.root, moves]];
  while (stack.length) {
    const [from, to] = stack.pop()!;
    for (const child of from.children) {
      const node = new ChildNode<PgnNodeData>({ san: child.move!.san });
      to.children.push(node);
      if (!child.transposedTo) stack.push([child, node]);
    }
  }
  const headers = new Map<string, string>([
    ['Event', name],
    ['Site', 'Tabiya'],
    ['White', rep.color === 'white' ? t('pgn.repertorio') : '?'],
    ['Black', rep.color === 'black' ? t('pgn.repertorio') : '?'],
    ['Result', '*'],
  ]);
  if (rep.root !== START_EPD) {
    headers.set('SetUp', '1');
    headers.set('FEN', rep.positions.get(rep.root) ?? `${rep.root} 0 1`);
  }
  return makePgn({ headers, moves, comments: [] });
}

/** Descarga el PGN en el navegador. */
export function downloadPgn(rep: Repertoire, name: string) {
  const blob = new Blob([exportPgn(rep, name)], { type: 'application/x-chess-pgn' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name.replace(/[\\/:*?"<>|]+/g, '_').trim() || t('pgn.archivo')}.pgn`;
  a.click();
  URL.revokeObjectURL(url);
}
