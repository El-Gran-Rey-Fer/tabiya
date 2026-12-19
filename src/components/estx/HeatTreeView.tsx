import { useTranslation } from 'react-i18next';
import { fmtSan } from '../../lib/notation';
import type { HeatNode } from '../../lib/heatTree';

const caret = (
  <svg className="car" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

const label = (ply: number, san: string) => `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '...'}${fmtSan(san)}`;

function Node({ n, max }: { n: HeatNode; max: number }) {
  const { t } = useTranslation();
  const heat = `color-mix(in srgb, var(--bad) ${Math.round(25 + Math.min(n.n / max, 1) * 75)}%, var(--surface-2))`;
  const row = (
    <>
      <span className="mvt">{label(n.ply, n.san)}</span>
      <span className="heat" aria-hidden="true"><span style={{ width: `${Math.max(6, Math.round(Math.min(n.n / max, 1) * 100))}%`, background: heat }} /></span>
      <span className={`hv ${n.n >= 10 ? 'neg' : ''}`} title={t('est.arbolVeces', { count: n.n })}>{n.n}×</span>
    </>
  );
  if (n.children.length === 0) return <li className="node"><div className="leafrow"><span className="nspacer" />{row}</div></li>;
  return (
    <li className="node">
      <details open={n.open}>
        <summary>{caret}{row}</summary>
        <ul>{n.children.map((c) => <Node key={c.id} n={c} max={max} />)}</ul>
      </details>
    </li>
  );
}

/** Árbol de calor de la maqueta: cada jugada con una barra de color y las veces que las partidas pasaron por ella. */
export function HeatTreeView({ nodes, max }: { nodes: HeatNode[]; max: number }) {
  return <ul className="tree">{nodes.map((n) => <Node key={n.id} n={n} max={Math.max(1, max)} />)}</ul>;
}
