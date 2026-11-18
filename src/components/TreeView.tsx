import { Fragment, useEffect, useRef, useState } from 'react';
import { moveClass, moveNumber, segment, type Tree, type TreeNode } from '../lib/tree';

interface Props {
  tree: Tree;
  /** id del nodo de la posición actual */
  current: string;
  onSelect: (id: string) => void;
  /** Jugadas provisionales (modo introducir), por moveKey */
  pending?: Set<string>;
}

/**
 * Árbol del repertorio como en ChessTempo: cada línea sigue hasta la siguiente
 * bifurcación; las variantes cuelgan debajo, sangradas y plegables.
 */
export function TreeView({ tree, current, onSelect, pending }: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const box = useRef<HTMLDivElement>(null);

  const toggle = (id: string) =>
    setCollapsed((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  // Mantiene visible la jugada actual.
  useEffect(() => {
    box.current?.querySelector('.tree-move.current')?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  if (tree.root.children.length === 0) return <p className="muted">El repertorio está vacío. Pulsa Introducir y mueve en el tablero para añadir líneas.</p>;

  const renderBlock = (start: TreeNode): React.ReactNode => {
    const nodes = segment(start);
    const last = nodes.at(-1)!;
    const branches = last.transposedTo ? [] : last.children;
    const isCollapsed = collapsed.has(last.id);
    return (
      <div className="tree-block" key={start.id}>
        <div className="tree-line">
          {branches.length > 1 ? (
            <button className="tree-toggle" aria-label={isCollapsed ? 'Desplegar' : 'Plegar'} onClick={() => toggle(last.id)}>
              {isCollapsed ? '+' : '−'}
            </button>
          ) : (
            <span className="tree-toggle-space" />
          )}
          <span className="tree-moves">
            {nodes.map((n, i) => {
              const { number, white } = moveNumber(n.ply, tree.blackStarts);
              const label = white ? `${number}.` : i === 0 ? `${number}...` : '';
              return (
                <Fragment key={n.id}>
                  <button
                    className={moveClass(n, current, pending)}
                    onClick={() => onSelect(n.id)}
                  >
                    {label}
                    {n.move!.san}
                  </button>
                  {n.transposedTo !== undefined && (
                    <button
                      className="tree-transpose"
                      title="Transposición: esta posición sigue en otra rama"
                      onClick={() => onSelect(n.transposedTo!)}
                    >
                      ⇄
                    </button>
                  )}
                </Fragment>
              );
            })}
            {isCollapsed && branches.length > 1 && <span className="muted"> ({branches.length} variantes)</span>}
          </span>
        </div>
        {branches.length > 1 && !isCollapsed && <div className="tree-children">{branches.map(renderBlock)}</div>}
      </div>
    );
  };

  return (
    <div className="tree" ref={box}>
      {tree.root.children.map(renderBlock)}
    </div>
  );
}
