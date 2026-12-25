import { useTranslation } from 'react-i18next';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from './Icon';
import { isOnPath, moveClass, moveKey, moveNumber, scrollDelta, segment, type Tree, type TreeNode } from '../lib/tree';
import type { Marks } from '../lib/study';
import { fmtSan } from '../lib/notation';

interface Props {
  tree: Tree;
  /** id del nodo de la posición actual */
  current: string;
  onSelect: (id: string) => void;
  /** Jugadas provisionales (modo introducir), por moveKey */
  pending?: Set<string>;
  /** Aciertos encendidos: color de cada jugada propia */
  colorOf?: (n: TreeNode) => string;
  /** Con datos de Lichess: cuánto se juega cada jugada del rival (0-1) */
  shareOf?: (n: TreeNode) => number | undefined;
  /** Menú de cada jugada (clic derecho o mantener pulsado) */
  menuOf?: (n: TreeNode) => MoveMenuItem[];
  /** ⭐ y sin estudiar: se ven en el árbol (lo que no se estudia, apagado) */
  marks?: Marks;
  /** La posición a la que lleva la jugada tiene nota del plan */
  hasNote?: (n: TreeNode) => boolean;
  /** Nombre propio de la rama en la posición a la que lleva la jugada */
  nameOf?: (n: TreeNode) => string | undefined;
}

export interface MoveMenuItem { label: string; icon: IconName; onClick: () => void; danger?: boolean }

/** Mantener pulsado en el móvil (iOS no avisa con el menú contextual). */
const LONG_PRESS_MS = 500;

/**
 * Árbol del repertorio como en ChessTempo: cada línea sigue hasta la siguiente
 * bifurcación; las variantes cuelgan debajo, sangradas y plegables.
 */
export function TreeView({ tree, current, onSelect, pending, shareOf, menuOf, marks, hasNote, nameOf, colorOf }: Props) {
  const { t } = useTranslation();
  // Las bifurcaciones fuera del camino de la jugada actual salen plegadas; a mano se abren (opened) o se cierran (closed).
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const box = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ node: TreeNode; x: number; y: number } | null>(null);
  const press = useRef<{ timer: number; fired: boolean } | null>(null);
  // Al soltar el dedo tras mantener pulsado, el móvil manda un toque a lo que queda debajo (el
  // fondo del menú): sin esta espera, el menú se cerraba nada más abrirse.
  const openedAt = useRef(0);
  const openMenu = (node: TreeNode, x: number, y: number) => { if (menuOf) { openedAt.current = Date.now(); setMenu({ node, x, y }); } };
  const closeMenu = () => { if (Date.now() - openedAt.current > 600) setMenu(null); };
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
  }, [menu]);

  const isFolded = (startId: string, id: string) => closed.has(id) || (!opened.has(id) && !isOnPath(startId, current));
  const toggle = (startId: string, id: string) => {
    const folded = isFolded(startId, id);
    const without = (s: Set<string>) => { const n = new Set(s); n.delete(id); return n; };
    const withId = (s: Set<string>) => new Set(s).add(id);
    if (folded) { setClosed(without); setOpened(withId); }
    else { setOpened(without); setClosed(withId); }
  };

  // Si la jugada actual está dentro de una variante plegada (por ejemplo, al seguir una
  // transposición), se despliega para que se vea.
  useEffect(() => {
    if (!current) return;
    const parts = current.split(' ');
    const ancestors = parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join(' '));
    setClosed((s) => (ancestors.some((a) => s.has(a)) ? new Set([...s].filter((id) => !ancestors.includes(id))) : s));
  }, [current]);

  // Mantiene visible la jugada actual dentro del árbol. No usar scrollIntoView: también mueve la
  // página entera y en el móvil, al añadir una jugada, dejaba el tablero fuera de la pantalla.
  // Solo cuando cambia la jugada actual (no al plegar a mano); si estaba en una variante plegada,
  // se espera a que se despliegue.
  const scrolledTo = useRef<string | null>(null);
  useEffect(() => {
    if (scrolledTo.current === current) return;
    const el = box.current;
    const cur = el?.querySelector('.tree-move.current');
    if (el && cur) {
      scrolledTo.current = current;
      el.scrollTop += scrollDelta(el.getBoundingClientRect(), cur.getBoundingClientRect());
    }
  }, [current, opened, closed]);

  if (tree.root.children.length === 0) return <p className="muted">{t('arbol.vacio')}</p>;

  const renderBlock = (start: TreeNode): React.ReactNode => {
    const nodes = segment(start);
    const last = nodes.at(-1)!;
    const branches = last.transposedTo ? [] : last.children;
    const isCollapsed = branches.length > 1 && isFolded(start.id, last.id);
    const renderMove = (n: TreeNode, i: number) => {
              const { number, white } = moveNumber(n.ply, tree.blackStarts);
              const label = white ? `${number}.` : i === 0 ? `${number}...` : '';
              return (
                <Fragment key={n.id}>
                  <button
                    className={`${moveClass(n, current, pending)}${marks?.noStudy.has(n.transposedTo ?? n.id) ? ' no-study' : ''}`}
                    style={colorOf && n.move!.ours && !pending?.has(moveKey(n.move!)) ? { color: colorOf(n) } : undefined}
                    onClick={() => { if (press.current?.fired) { press.current = null; return; } onSelect(n.id); }}
                    onContextMenu={menuOf ? (e) => { e.preventDefault(); openMenu(n, e.clientX, e.clientY); } : undefined}
                    onPointerDown={menuOf ? (e) => {
                      if (e.pointerType !== 'touch') return;
                      const { clientX, clientY } = e;
                      press.current = { fired: false, timer: window.setTimeout(() => { press.current!.fired = true; openMenu(n, clientX, clientY); }, LONG_PRESS_MS) };
                    } : undefined}
                    onPointerUp={() => { if (press.current && !press.current.fired) { clearTimeout(press.current.timer); press.current = null; } }}
                    onPointerMove={(e) => { if (press.current && !press.current.fired && (Math.abs(e.movementX) + Math.abs(e.movementY) > 6)) { clearTimeout(press.current.timer); press.current = null; } }}
                  >
                    {nameOf?.(n) && <span className="tree-branch-name" title={nameOf(n)}>{nameOf(n)}</span>}
                    {label}
                    {fmtSan(n.move!.san)}
                    {n.move!.important && <span className="tree-mark star" title={t('arbol.importante')}><Icon name="star" size={12} filled /></span>}
                    {hasNote?.(n) && <span className="tree-mark note" title={t('arbol.tieneNota')}><Icon name="message" size={12} /></span>}
                    {n.move!.noStudy && <span className="tree-mark off" title={t('arbol.sinEstudiar')}><Icon name="eyeOff" size={12} /></span>}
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
    };
    // Al principio de cada rama del rival, cuánto la juegan en Lichess.
    const share0 = !nodes[0].move!.ours ? shareOf?.(nodes[0]) : undefined;
    const isImportant = (n: TreeNode) => !!marks?.important.has(n.transposedTo ?? n.id);
    const runs: { important: boolean; items: { n: TreeNode; i: number }[] }[] = [];
    nodes.forEach((n, i) => {
      const imp = isImportant(n);
      const last = runs.at(-1);
      if (last && last.important === imp) last.items.push({ n, i });
      else runs.push({ important: imp, items: [{ n, i }] });
    });
    return (
      <div className="tree-block" key={start.id}>
        <div className="tree-line">
          {branches.length > 1 ? (
            <button className="tree-toggle" aria-label={isCollapsed ? t('arbol.desplegar') : t('arbol.plegar')} onClick={() => toggle(start.id, last.id)}>
              {isCollapsed ? '+' : '−'}
            </button>
          ) : (
            <span className="tree-toggle-space" />
          )}
          <span className="tree-moves">
            {share0 !== undefined && <span className="tree-share" title={t('arbol.porcentajeLichess')}>{Math.round(share0 * 100)}%</span>}
            {runs.map((run) => run.important
              // Lo importante, resaltado de seguido (también si la línea salta de renglón).
              ? <span className="tree-run" key={run.items[0].n.id}>{run.items.map(({ n, i }) => renderMove(n, i))}</span>
              : run.items.map(({ n, i }) => renderMove(n, i)))}
            {isCollapsed && (() => {
              const names = branches.map((b) => nameOf?.(b)).filter((x): x is string => !!x);
              if (names.length === 0) return <span className="muted">{t('arbol.variantes', { count: branches.length })}</span>;
              const extra = names.length > 3 ? t('arbol.masVariantes', { count: names.length - 3 }) : '';
              return <span className="muted"> ({names.slice(0, 3).join(', ')}{extra})</span>;
            })()}
          </span>
        </div>
        {branches.length > 1 && !isCollapsed && <div className="tree-children">{branches.map(renderBlock)}</div>}
      </div>
    );
  };

  const items = menu && menuOf ? menuOf(menu.node) : [];
  return (
    <div className={colorOf ? 'tree hits' : 'tree'} ref={box}>
      {tree.root.children.map(renderBlock)}
      {menu && items.length > 0 && (
        <>
          <div className="move-menu-backdrop" onClick={closeMenu} onContextMenu={(e) => { e.preventDefault(); closeMenu(); }} />
          <div className="move-menu" role="menu" style={menuPosition(menu.x, menu.y, items.length)}>
            <p className="move-menu-title">{(() => { const { number, white } = moveNumber(menu.node.ply, tree.blackStarts); return `${number}${white ? '.' : '...'}${fmtSan(menu.node.move!.san)}`; })()}</p>
            {items.map((it) => (
              <button key={it.label} role="menuitem" className={it.danger ? 'danger' : ''} onClick={() => { setMenu(null); it.onClick(); }}>
                <Icon name={it.icon} />{it.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Que el menú quepa en la pantalla: junto al dedo o al ratón, sin salirse. */
function menuPosition(x: number, y: number, n: number): React.CSSProperties {
  const w = 240, h = 44 + n * 44;
  const left = Math.max(8, Math.min(x, window.innerWidth - w - 8));
  const top = y + h + 8 > window.innerHeight ? Math.max(8, y - h) : y;
  return { left, top, width: w };
}
