import { useTranslation } from 'react-i18next';
import { numero } from '../i18n';
import { useEffect, useMemo, useState } from 'react';
import { moveLabel } from './Games';
import { speedLabel, type Speed } from '../lib/games';
import { t as tr } from '../i18n';
import { gamesPage, type StoredGame } from '../lib/gamesStore';
import { loadOpenings } from '../lib/openings';
import type { Repertoire } from '../lib/repertoire';
import { cardKey, type CardRow } from '../lib/srs';
import { avgElo, hardest, PERIODS, periodLabel, progress, repertoireStats, score, type Period, type Spot, type Tally } from '../lib/stats';
import { ProgressChart } from './ProgressChart';
import { loadCards } from '../lib/store';
import { buildTree, lineText } from '../lib/tree';
import { fmtSan } from '../lib/notation';
import { MiniBoard, type MiniArrow } from './MiniBoard';
import { epdToFen } from '../lib/store';
import { otherBookMoves } from '../lib/store';
import { uncoveredLines, type Uncovered } from '../lib/explorer';
import { useLichessData } from '../lib/useLichessData';
import { reachOf } from '../lib/study';

const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)} %` : tr('comun.sinDato'));
const res = (t: Tally) => `+${t.win} =${t.draw} −${t.loss}`;
const topPlayed = (s: Spot) => [...s.played.entries()].sort((a, b) => b[1] - a[1]);

/**
 * Estadísticas de un repertorio: cómo te va en tus partidas con él, dónde te
 * sales tú, qué te falta en el libro, dónde se acaba tu preparación, resultados
 * por apertura y las posiciones que más te cuestan al repasar.
 */
export function RepStats({ repertoireId, rep, onOpenAt }: { repertoireId: string; rep: Repertoire; onOpenAt: (epd: string) => void }) {
  const { t } = useTranslation();
  const [games, setGames] = useState<StoredGame[] | null>(null);
  const [cards, setCards] = useState<Map<string, CardRow> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [speed, setSpeed] = useState('');
  const [year, setYear] = useState('');
  const [namesReady, setNames] = useState(false);
  const [period, setPeriod] = useState<Period>('season');

  useEffect(() => {
    loadOpenings().then(() => setNames(true));
    // Solo las partidas de este repertorio, filtradas en el servidor.
    gamesPage({ rep: repertoireId }, 0, 20000).then((p) => setGames(p.rows)).catch((e) => setError(e.message ?? String(e)));
    loadCards().then(setCards).catch(() => setCards(new Map()));
  }, [repertoireId]);

  const tree = useMemo(() => buildTree(rep), [rep]);
  // Línea del árbol hasta una posición (para nombrar las que más cuestan).
  const lineOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const n of tree.byId.values()) if (n.transposedTo === undefined && !m.has(n.epd)) m.set(n.epd, n.id);
    return (epd: string) => { const id = m.get(epd); return id === undefined ? '?' : id === '' ? t('stats.posInicial') : lineText(tree, id); };
  }, [tree]);

  const filtered = useMemo(() => (games ?? []).filter((g) => (!speed || g.speed === speed) && (!year || g.played_at?.startsWith(year))), [games, speed, year]);
  const s = useMemo(() => repertoireStats(filtered, tree), [filtered, tree, namesReady]); // eslint-disable-line react-hooks/exhaustive-deps
  const speeds = useMemo(() => [...new Set((games ?? []).map((g) => g.speed).filter(Boolean) as Speed[])], [games]);
  const years = useMemo(() => [...new Set((games ?? []).map((g) => g.played_at?.slice(0, 4)).filter(Boolean) as string[])].sort().reverse(), [games]);
  // Tus tarjetas son comunes a todos los repertorios: aquí, solo las jugadas de este.
  const keys = useMemo(() => {
    const k = new Set<string>();
    for (const [from, list] of rep.moves) for (const m of list) if (m.ours) k.add(cardKey(from, m.to));
    return k;
  }, [rep]);
  const sanOf = (epd: string, to: string) => rep.moves.get(epd)?.find((m) => m.to === to)?.san ?? '';
  const hard = useMemo(() => (cards ? hardest(new Map([...cards].filter(([k]) => keys.has(k)))) : []), [cards, keys]);
  // El progreso usa ritmo pero no año: precisamente se compara en el tiempo.
  const prog = useMemo(() => progress((games ?? []).filter((g) => !speed || g.speed === speed), period), [games, speed, period]);

  if (error) return <p className="error">{error}</p>;
  if (!games) return <p className="muted">{t('comun.cargando')}</p>;
  const n = s.total.games;

  return (
    <section className="stats">
      {games.length > 0 && (
        <div className="games-filters">
          <select value={speed} onChange={(e) => setSpeed(e.target.value)}><option value="">{t('partidas.todosRitmos')}</option>{speeds.map((x) => <option key={x} value={x}>{speedLabel(x)}</option>)}</select>
          <select value={year} onChange={(e) => setYear(e.target.value)}><option value="">{t('partidas.todosAnos')}</option>{years.map((y) => <option key={y}>{y}</option>)}</select>
        </div>
      )}

      <h3>{t('stats.tusPartidas')}</h3>
      {n === 0 ? (
        <p className="muted">{speed || year ? t('stats.sinPartidasFiltro') : t('stats.sinPartidas')}</p>
      ) : (
        <dl className="stats-cards">
          <div><dt>{t('stats.partidas')}</dt><dd>{numero(n)}</dd></div>
          <div><dt>{t('stats.resultado')}</dt><dd>{res(s.total)} · {score(s.total) ?? t('comun.sinDato')} %</dd></div>
          <div><dt>{t('stats.eloRival')}</dt><dd>{avgElo(s.total) ?? t('comun.sinDato')}</dd></div>
          <div><dt>{t('stats.enLibro')}</dt><dd>{t('stats.enLibroValor', { value: s.bookMovesAvg?.toFixed(1) ?? t('comun.sinDato') })}</dd></div>
          <div><dt>{t('stats.teSaliste')}</dt><dd>{numero(s.kinds.mine)} ({pct(s.kinds.mine, n)})</dd></div>
          <div><dt>{t('stats.seSalio')}</dt><dd>{numero(s.kinds.gap)} ({pct(s.kinds.gap, n)})</dd></div>
          <div><dt>{t('stats.finPrep')}</dt><dd>{numero(s.kinds.end)} ({pct(s.kinds.end, n)})</dd></div>
          <div><dt>{t('stats.dentro')}</dt><dd>{numero(s.kinds.inside)} ({pct(s.kinds.inside, n)})</dd></div>
        </dl>
      )}

      <h3>{t('stats.mejoras')}</h3>
      {prog.length < 2 ? (
        <p className="muted">{speed ? t(`stats.faltanPeriodosRitmo.${period}`) : t(`stats.faltanPeriodos.${period}`)}</p>
      ) : (
        <>
          <div className="games-filters">
            {PERIODS.map((p) => (
              <button key={p} className={p === period ? 'primary' : ''} onClick={() => setPeriod(p)}>{periodLabel(p)}</button>
            ))}
            <span className="muted">{t('stats.huecos')}</span>
          </div>
          <div className="pcharts">
            <ProgressChart title={t('stats.gTeSaliste')} hint={t('stats.gTeSalisteHint')} unit=" %" max={100}
              points={prog.map((p) => ({ label: p.label, value: p.minePct, n: p.games }))} />
            <ProgressChart title={t('stats.gEnLibro')} hint={t('stats.gEnLibroHint')}
              points={prog.map((p) => ({ label: p.label, value: p.bookMoves, n: p.games }))} />
            <ProgressChart title={t('stats.gPuntuacion')} hint={t('stats.gPuntuacionHint')} unit=" %" max={100}
              points={prog.map((p) => ({ label: p.label, value: p.score, n: p.games }))} />
          </div>
        </>
      )}

      {s.mine.length > 0 && (
        <SpotTable title={t('stats.dondeSales')} hint={t('stats.dondeSalesHint')} spots={s.mine} onOpenAt={onOpenAt} color={rep.color}
          arrows={(x) => [...x.expected.map((san) => ({ san, brush: 'green' as const })), ...topPlayed(x).slice(0, 1).map(([san]) => ({ san, brush: 'red' as const }))]}
          what={(x) => t('stats.jugaste', { played: topPlayed(x).map(([san, c]) => `${moveLabel(x.ply, san)}${c > 1 ? ` (${c})` : ''}`).join(', '), book: x.expected.map((e) => moveLabel(x.ply, e)).join(t('partidas.o')) })} />
      )}
      {s.gaps.length > 0 && (
        <SpotTable title={t('stats.faltaLibro')} hint={t('stats.faltaLibroHint')} spots={s.gaps} onOpenAt={onOpenAt} color={rep.color}
          arrows={(x) => topPlayed(x).slice(0, 1).map(([san]) => ({ san, brush: 'red' as const }))}
          what={(x) => t('stats.rivalJugo', { played: topPlayed(x).map(([san]) => moveLabel(x.ply, san)).join(', '), book: x.expected.map((e) => moveLabel(x.ply, e)).join(', ') })} />
      )}
      {s.ends.length > 0 && (
        <SpotTable title={t('stats.acabaPrep')} hint={t('stats.acabaPrepHint')} spots={s.ends} onOpenAt={onOpenAt} color={rep.color}
          arrows={(x) => topPlayed(x).slice(0, 1).map(([san]) => ({ san, brush: 'red' as const }))}
          what={(x) => t('stats.luegoSeJugo', { played: topPlayed(x).map(([san, c]) => `${moveLabel(x.ply, san)}${c > 1 ? ` (${c})` : ''}`).join(', ') })} />
      )}

      <UncoveredTable rep={rep} repertoireId={repertoireId} tree={tree} onOpenAt={onOpenAt} />

      {s.openings.length > 0 && (
        <>
          <h3>{t('stats.porApertura')}</h3>
          <div className="table-scroll"><table className="stats-table">
            <thead><tr><th>{t('stats.apertura')}</th><th>{t('stats.partidas')}</th><th>{t('stats.resultado')}</th><th>{t('stats.puntuacion')}</th><th>{t('stats.eloRival')}</th></tr></thead>
            <tbody>
              {s.openings.map((o) => (
                <tr key={o.name}><td>{o.name}</td><td>{numero(o.tally.games)}</td><td>{res(o.tally)}</td><td>{score(o.tally) ?? t('comun.sinDato')} %</td><td>{avgElo(o.tally) ?? t('comun.sinDato')}</td></tr>
              ))}
            </tbody>
          </table></div>
        </>
      )}

      <h3>{t('stats.cuestan')}</h3>
      {hard.length === 0 ? <p className="muted">{t('stats.sinFallos')}</p> : (
        <div className="table-scroll"><table className="stats-table">
          <thead><tr><th></th><th>{t('stats.posicion')}</th><th>{t('stats.fallos')}</th><th>{t('stats.intentos')}</th><th></th></tr></thead>
          <tbody>
            {hard.map(({ card, attempts }) => (
              <tr key={card.epd}>
                <td className="board-cell"><MiniBoard fen={epdToFen(card.epd)} orientation={rep.color} arrows={[{ san: sanOf(card.epd, card.to), brush: 'green' }]} /></td>
                <td>{lineOf(card.epd)} → <strong>{fmtSan(sanOf(card.epd, card.to))}</strong></td><td>{numero(card.failures)} ({pct(card.failures, attempts)})</td><td>{numero(attempts)}</td>
                <td><button className="link" onClick={() => onOpenAt(card.epd)}>{t('stats.ver')}</button></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </section>
  );
}

function SpotTable({ title, hint, spots, what, onOpenAt, color, arrows }: {
  title: string; hint: string; spots: Spot[]; what: (s: Spot) => React.ReactNode; onOpenAt: (epd: string) => void;
  /** Para orientar el tablero */
  color: 'white' | 'black';
  /** Flechas en el tablero de cada fila */
  arrows: (s: Spot) => MiniArrow[];
}) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const list = all ? spots : spots.slice(0, 8);
  return (
    <>
      <h3>{title}</h3>
      <p className="muted">{hint}</p>
      <div className="table-scroll"><table className="stats-table">
        <thead><tr><th></th><th>{t('stats.veces')}</th><th>{t('stats.quePaso')}</th><th>{t('stats.resultado')}</th><th>{t('stats.ultima')}</th><th></th></tr></thead>
        <tbody>
          {list.map((x) => (
            <tr key={x.epd + [...x.played.keys()].join()}>
              <td className="board-cell"><MiniBoard fen={epdToFen(x.epd)} orientation={color} arrows={arrows(x)} /></td>
              <td>{numero(x.tally.games)}</td><td>{what(x)}</td><td>{res(x.tally)}</td><td className="muted">{x.lastDate ?? t('comun.sinDato')}</td>
              <td><button className="link" onClick={() => onOpenAt(x.epd)}>{t('stats.verArbol')}</button></td>
            </tr>
          ))}
        </tbody>
      </table></div>
      {spots.length > 8 && <button className="link" onClick={() => setAll(!all)}>{all ? t('stats.verMenos') : t('stats.verTodas', { count: spots.length })}</button>}
    </>
  );
}

/**
 * Lo que más te puede salir y tu libro no tiene, según Lichess: jugadas del
 * rival pesadas por lo a menudo que llegas a la posición. Si la tienes en otro
 * repertorio del mismo color, se dice (no es un hueco de verdad).
 */
function UncoveredTable({ rep, repertoireId, tree, onOpenAt }: { rep: Repertoire; repertoireId: string; tree: ReturnType<typeof buildTree>; onOpenAt: (epd: string) => void }) {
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
