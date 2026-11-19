import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { loadOpenings, openingName } from '../lib/openings';
import { moveClass, moveNumber, pathTo, type Tree, type TreeNode } from '../lib/tree';

/** Panel de partida: apertura, línea actual y navegación, como en ChessTempo. */
export function GamePanel({ tree, current, base, notice, onSelect, pending, children, readOnly, line }: {
  tree: Tree; current: string; base: TreeNode; notice: string | null; onSelect: (id: string) => void;
  pending?: Set<string>; children?: React.ReactNode;
  /** Solo mostrar la línea (en el estudio): sin navegación ni jugadas pulsables */
  readOnly?: boolean;
  /** Jugadas a mostrar, si no son el camino del árbol hasta la actual (p. ej. tras una transposición) */
  line?: TreeNode[];
}) {
  const [, setReady] = useState(false);
  useEffect(() => { loadOpenings().then(() => setReady(true)); }, []);

  const path = line ?? pathTo(tree, current);
  const name = openingName([tree.root.epd, ...path.map((n) => n.epd)]);
  const parent = path.length > 1 ? path[path.length - 2].id : '';
  const next = base.children.length === 1 ? base.children[0] : undefined;

  return (
    <section className="game-panel">
      <div className="opening">{name ?? (path.length ? 'Apertura sin nombre' : 'Posición inicial')}</div>
      <div className="line">
        {path.length === 0 && <span className="muted">{readOnly ? 'Posición inicial.' : 'Mueve en el tablero o elige una jugada del árbol.'}</span>}
        {path.map((n, i) => {
          const { number, white } = moveNumber(n.ply, tree.blackStarts);
          return (
            <span key={n.id}>
              {(white || i === 0) && <span className="num">{number}{white ? '.' : '...'}</span>}
              {readOnly
                ? <span className={moveClass(n, current, pending)}>{n.move!.san}</span>
                : <button className={moveClass(n, current, pending)} onClick={() => onSelect(n.id)}>{n.move!.san}</button>}
            </span>
          );
        })}
      </div>
      {!readOnly && <div className="nav">
        <button title="Inicio" disabled={!current} onClick={() => onSelect('')}>⏮</button>
        <button title="Atrás (←)" disabled={!current} onClick={() => onSelect(parent)} aria-label="Atrás"><Icon name="prev" /></button>
        <button title="Adelante (→)" disabled={!next} onClick={() => next && onSelect(next.id)} aria-label="Adelante"><Icon name="next" /></button>
        {base.children.length > 1 && <span className="muted">{base.children.length} continuaciones: elige en el tablero o en el árbol</span>}
        {notice && <span className="error">{notice}</span>}
      </div>}
      {children}
    </section>
  );
}
