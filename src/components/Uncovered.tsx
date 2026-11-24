import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { numero } from '../i18n';
import { moveLabel } from './Games';
import type { Repertoire } from '../lib/repertoire';
import { lineText, type Tree } from '../lib/tree';
import { MiniBoard } from './MiniBoard';
import { epdToFen, otherBookMoves } from '../lib/store';
import { uncoveredLines, type Uncovered } from '../lib/explorer';
import { useLichessData } from '../lib/useLichessData';
import { reachOf } from '../lib/study';

/**
 * Lo que más te puede salir y tu libro no tiene, según Lichess: jugadas del
 * rival pesadas por lo a menudo que llegas a la posición. Si la tienes en otro
 * repertorio del mismo color, se dice (no es un hueco de verdad).
 */
export function UncoveredTable({ rep, repertoireId, tree, onOpenAt }: { rep: Repertoire; repertoireId: string; tree: Tree; onOpenAt: (epd: string) => void }) {
  const { t } = useTranslation();
  const { data, state } = useLichessData(rep, tree);
  const rival = rep.color === 'white' ? 'b' : 'w';
  const nodes = useMemo(() => [...tree.byId.values()]
    .filter((n) => n.transposedTo === undefined && n.epd.split(' ')[1] === rival)
    .map((n) => ({ id: n.id, epd: n.epd, book: n.children.map((c) => c.move!.san) })), [tree, rival]);
  // Lo que tienes en otro repertorio del mismo color no es un hueco: no sale.
  const [elsewhere, setElsewhere] = useState<Set<string> | null>(null);
  useEffect(() => {
    let live = true;
    otherBookMoves([...new Set(nodes.map((n) => n.epd))], rep.color, repertoireId).then((s) => { if (live) setElsewhere(s); });
    return () => { live = false; };
  }, [nodes, rep.color, repertoireId]);
  const list = useMemo(() => {
    if (!data.size || !elsewhere) return [];
    const reach = reachOf(tree, (epd) => data.get(epd));
    const byEpd = new Map<string, string[]>();
    for (const k of elsewhere) { const i = k.lastIndexOf('|'); const e = k.slice(0, i); byEpd.set(e, [...(byEpd.get(e) ?? []), k.slice(i + 1)]); }
    const withOthers = nodes.map((n) => ({ ...n, book: [...n.book, ...(byEpd.get(n.epd) ?? [])] }));
    return uncoveredLines(withOthers, (epd) => data.get(epd), (id) => reach.get(id));
  }, [data, tree, nodes, elsewhere]);
  const keyOf = (u: Uncovered) => `${u.epd}|${u.move.san}`;
  const loading = state && !state.stop;
  if (!list.length && !loading) return null;
  return (
    <>
      <h3>{t('stats.noCubres')}</h3>
      <p className="muted">{t('stats.noCubresHint')}</p>
      {loading && <p className="muted small">{t('lichess.cargando', { done: state.done, total: state.total })}</p>}
      {list.length > 0 && (
        <div className="table-scroll"><table className="stats-table">
          <thead><tr><th></th><th>{t('stats.posicion')}</th><th>{t('stats.frecuencia')}</th><th></th></tr></thead>
          <tbody>
            {list.map((u) => {
              const node = tree.byId.get(u.nodeId)!;
              return (
                <tr key={keyOf(u)}>
                  <td className="board-cell"><MiniBoard fen={epdToFen(u.epd)} orientation={rep.color} arrows={[{ san: u.move.san, brush: 'red' }]} /></td>
                  <td>{node.id === '' ? '' : `${lineText(tree, node.id)} `}<strong>{moveLabel(node.ply + 1, u.move.san)}</strong></td>
                  <td>{numero(u.freq * 100, { maximumFractionDigits: u.freq < 0.1 ? 1 : 0 })} %</td>
                  <td><button className="link" onClick={() => onOpenAt(u.epd)}>{t('stats.verArbol')}</button></td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      )}
    </>
  );
}
