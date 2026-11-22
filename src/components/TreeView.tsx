import { useTranslation } from 'react-i18next';
import { Fragment, useEffect, useRef, useState } from 'react';
import { moveClass, moveNumber, segment, type Tree, type TreeNode } from '../lib/tree';
import { fmtSan } from '../lib/notation';

interface Props {
  tree: Tree;
  /** id del nodo de la posición actual */
  current: string;
  onSelect: (id: string) => void;
  /** Jugadas provisionales (modo introducir), por moveKey */
  pending?: Set<string>;
  /** Con datos de Lichess: cuánto se juega cada jugada del rival (0-1) */
  shareOf?: (n: TreeNode) => number | undefined;
}

/**
 * Árbol del repertorio como en ChessTempo: cada línea sigue hasta la siguiente
 * bifurcación; las variantes cuelgan debajo, sangradas y plegables.
 */
export function TreeView({ tree, current, onSelect, pending, shareOf }: Props) {
  const { t } = useTranslation();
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

  if (tree.root.children.length === 0) return <p className="muted">{t('arbol.vacio')}</p>;

  const renderBlock = (start: TreeNode): React.ReactNode => {
    const nodes = segment(start);
    const last = nodes.at(-1)!;
    const branches = last.transposedTo ? [] : last.children;
    const isCollapsed = collapsed.has(last.id);
    return (
      <div className="tree-block" key={start.id}>
        <div className="tree-line">
          {branches.length > 1 ? (
            <button className="tree-toggle" aria-label={isCollapsed ? t('arbol.desplegar') : t('arbol.plegar')} onClick={() => toggle(last.id)}>
              {isCollapsed ? '+' : '−'}
            </button>
          ) : (
            <span className="tree-toggle-space" />
          )}
          <span className="tree-moves">
            {nodes.map((n, i) => {
              const { number, white } = moveNumber(n.ply, tree.blackStarts);
              const label = white ? `${number}.` : i === 0 ? `${number}...` : '';
              // Al principio de cada rama del rival, cuánto la juegan en Lichess.
              const share = i === 0 && !n.move!.ours ? shareOf?.(n) : undefined;
              return (
                <Fragment key={n.id}>
                  {share !== undefined && <span className="tree-share" title={t('arbol.porcentajeLichess')}>{Math.round(share * 100)}%</span>}
                  <button
                    className={moveClass(n, current, pending)}
                    onClick={() => onSelect(n.id)}
                  >
                    {label}
                    {fmtSan(n.move!.san)}
                  </button>
                  {n.transposedTo !== undefined && (
                    <button
                      className="tree-transpose"
                      title={t('arbol.transposicion')}
                      onClick={() => onSelect(n.transposedTo!)}
                    >
                      ⇄
                    </button>
                  )}
                </Fragment>
              );
            })}
            {isCollapsed && branches.length > 1 && <span className="muted">{t('arbol.variantes', { count: branches.length })}</span>}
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
