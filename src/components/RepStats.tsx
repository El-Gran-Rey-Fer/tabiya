import { useEffect, useMemo, useState } from 'react';
import { moveLabel } from './Games';
import { SPEED_LABEL, type Speed } from '../lib/games';
import { listGames, type StoredGame } from '../lib/gamesStore';
import { loadOpenings } from '../lib/openings';
import type { Repertoire } from '../lib/repertoire';
import type { CardRow } from '../lib/srs';
import { avgElo, hardest, PERIOD_LABEL, progress, repertoireStats, score, type Period, type Spot, type Tally } from '../lib/stats';
import { ProgressChart } from './ProgressChart';
import { loadCards } from '../lib/store';
import { buildTree, lineText } from '../lib/tree';

const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)} %` : '—');
const res = (t: Tally) => `+${t.win} =${t.draw} −${t.loss}`;
const topPlayed = (s: Spot) => [...s.played.entries()].sort((a, b) => b[1] - a[1]);

/**
 * Estadísticas de un repertorio: cómo te va en tus partidas con él, dónde te
 * sales tú, qué te falta en el libro, dónde se acaba tu preparación, resultados
 * por apertura y las posiciones que más te cuestan al repasar.
 */
export function RepStats({ repertoireId, rep, onOpenAt }: { repertoireId: string; rep: Repertoire; onOpenAt: (epd: string) => void }) {
  const [games, setGames] = useState<StoredGame[] | null>(null);
  const [cards, setCards] = useState<Map<string, CardRow> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [speed, setSpeed] = useState('');
  const [year, setYear] = useState('');
  const [namesReady, setNames] = useState(false);
  const [period, setPeriod] = useState<Period>('season');

  useEffect(() => {
    loadOpenings().then(() => setNames(true));
    listGames().then((g) => setGames(g.filter((x) => x.deviation?.repertoire_id === repertoireId))).catch((e) => setError(e.message ?? String(e)));
    loadCards(repertoireId).then(setCards).catch(() => setCards(new Map()));
  }, [repertoireId]);

  const tree = useMemo(() => buildTree(rep), [rep]);
  // Línea del árbol hasta una posición (para nombrar las que más cuestan).
  const lineOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const n of tree.byId.values()) if (n.transposedTo === undefined && !m.has(n.epd)) m.set(n.epd, n.id);
    return (epd: string) => { const id = m.get(epd); return id === undefined ? '?' : id === '' ? 'Posición inicial' : lineText(tree, id); };
  }, [tree]);

  const filtered = useMemo(() => (games ?? []).filter((g) => (!speed || g.speed === speed) && (!year || g.played_at?.startsWith(year))), [games, speed, year]);
  const s = useMemo(() => repertoireStats(filtered), [filtered, namesReady]); // eslint-disable-line react-hooks/exhaustive-deps
  const speeds = useMemo(() => [...new Set((games ?? []).map((g) => g.speed).filter(Boolean) as Speed[])], [games]);
  const years = useMemo(() => [...new Set((games ?? []).map((g) => g.played_at?.slice(0, 4)).filter(Boolean) as string[])].sort().reverse(), [games]);
  const hard = useMemo(() => (cards ? hardest(cards) : []), [cards]);
  // El progreso usa ritmo pero no año: precisamente se compara en el tiempo.
  const prog = useMemo(() => progress((games ?? []).filter((g) => !speed || g.speed === speed), period), [games, speed, period]);

  if (error) return <p className="error">{error}</p>;
  if (!games) return <p className="muted">Cargando…</p>;
  const n = s.total.games;

  return (
    <section className="stats">
      {games.length > 0 && (
        <div className="games-filters">
          <select value={speed} onChange={(e) => setSpeed(e.target.value)}><option value="">Todos los ritmos</option>{speeds.map((x) => <option key={x} value={x}>{SPEED_LABEL[x]}</option>)}</select>
          <select value={year} onChange={(e) => setYear(e.target.value)}><option value="">Todos los años</option>{years.map((y) => <option key={y}>{y}</option>)}</select>
        </div>
      )}

      <h3>Tus partidas con este repertorio</h3>
      {n === 0 ? (
        <p className="muted">Aún no hay partidas tuyas con este repertorio{speed || year ? ' con estos filtros' : ''}. Impórtalas en la pestaña Partidas.</p>
      ) : (
        <dl className="stats-cards">
          <div><dt>Partidas</dt><dd>{n}</dd></div>
          <div><dt>Resultado</dt><dd>{res(s.total)} · {score(s.total) ?? '—'} %</dd></div>
          <div><dt>Elo medio rival</dt><dd>{avgElo(s.total) ?? '—'}</dd></div>
          <div><dt>Jugadas en el libro</dt><dd>{s.bookMovesAvg?.toFixed(1) ?? '—'} de media</dd></div>
          <div><dt>Te saliste tú</dt><dd>{s.kinds.mine} ({pct(s.kinds.mine, n)})</dd></div>
          <div><dt>Se salió el rival</dt><dd>{s.kinds.gap} ({pct(s.kinds.gap, n)})</dd></div>
          <div><dt>Fin de preparación</dt><dd>{s.kinds.end} ({pct(s.kinds.end, n)})</dd></div>
          <div><dt>Dentro del libro</dt><dd>{s.kinds.inside} ({pct(s.kinds.inside, n)})</dd></div>
        </dl>
      )}

      <h3>¿Mejoras?</h3>
      {prog.length < 2 ? (
        <p className="muted">Para ver la evolución hacen falta partidas de al menos dos {period === 'quarter' ? 'trimestres' : period === 'season' ? 'temporadas' : 'años'}{speed ? ' con este ritmo' : ''}.</p>
      ) : (
        <>
          <div className="games-filters">
            {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => (
              <button key={p} className={p === period ? 'primary' : ''} onClick={() => setPeriod(p)}>{PERIOD_LABEL[p]}</button>
            ))}
            <span className="muted">Los puntos huecos son periodos con menos de 3 partidas.</span>
          </div>
          <div className="pcharts">
            <ProgressChart title="Te saliste tú" hint="% de partidas; mejor si baja" unit=" %" max={100}
              points={prog.map((p) => ({ label: p.label, value: p.minePct, n: p.games }))} />
            <ProgressChart title="Jugadas en el libro" hint="media; mejor si sube"
              points={prog.map((p) => ({ label: p.label, value: p.bookMoves, n: p.games }))} />
            <ProgressChart title="Puntuación" hint="% de puntos" unit=" %" max={100}
              points={prog.map((p) => ({ label: p.label, value: p.score, n: p.games }))} />
          </div>
        </>
      )}

      {s.mine.length > 0 && (
        <SpotTable title="Dónde te sales tú" hint="Posiciones de tu libro donde jugaste otra cosa. Son las que más conviene repasar." spots={s.mine} onOpenAt={onOpenAt}
          what={(x) => <>Jugaste {topPlayed(x).map(([san, c]) => `${moveLabel(x.ply, san)}${c > 1 ? ` (${c})` : ''}`).join(', ')}; el libro dice {x.expected.map((e) => moveLabel(x.ply, e)).join(' o ')}</>} />
      )}
      {s.gaps.length > 0 && (
        <SpotTable title="Lo que te falta en el libro" hint="Respuestas del rival que no tienes preparadas, de más a menos frecuentes." spots={s.gaps} onOpenAt={onOpenAt}
          what={(x) => <>El rival jugó {topPlayed(x).map(([san]) => moveLabel(x.ply, san)).join(', ')}; tu libro tiene {x.expected.map((e) => moveLabel(x.ply, e)).join(', ')}</>} />
      )}
      {s.ends.length > 0 && (
        <SpotTable title="Donde se acaba tu preparación" hint="Posiciones donde tu libro termina y la partida siguió." spots={s.ends} onOpenAt={onOpenAt}
          what={(x) => <>Luego se jugó {topPlayed(x).map(([san, c]) => `${moveLabel(x.ply, san)}${c > 1 ? ` (${c})` : ''}`).join(', ')}</>} />
      )}

      {s.openings.length > 0 && (
        <>
          <h3>Resultados por apertura</h3>
          <table className="stats-table">
            <thead><tr><th>Apertura</th><th>Partidas</th><th>Resultado</th><th>Puntuación</th><th>Elo medio rival</th></tr></thead>
            <tbody>
              {s.openings.map((o) => (
                <tr key={o.name}><td>{o.name}</td><td>{o.tally.games}</td><td>{res(o.tally)}</td><td>{score(o.tally) ?? '—'} %</td><td>{avgElo(o.tally) ?? '—'}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <h3>Las que más te cuestan al repasar</h3>
      {hard.length === 0 ? <p className="muted">Todavía no hay posiciones con fallos repetidos.</p> : (
        <table className="stats-table">
          <thead><tr><th>Posición</th><th>Fallos</th><th>Intentos</th><th></th></tr></thead>
          <tbody>
            {hard.map(({ card, attempts }) => (
              <tr key={card.epd}>
                <td>{lineOf(card.epd)}</td><td>{card.failures} ({pct(card.failures, attempts)})</td><td>{attempts}</td>
                <td><button className="link" onClick={() => onOpenAt(card.epd)}>ver</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function SpotTable({ title, hint, spots, what, onOpenAt }: {
  title: string; hint: string; spots: Spot[]; what: (s: Spot) => React.ReactNode; onOpenAt: (epd: string) => void;
}) {
  const [all, setAll] = useState(false);
  const list = all ? spots : spots.slice(0, 8);
  return (
    <>
      <h3>{title}</h3>
      <p className="muted">{hint}</p>
      <table className="stats-table">
        <thead><tr><th>Veces</th><th>Qué pasó</th><th>Resultado</th><th>Última</th><th></th></tr></thead>
        <tbody>
          {list.map((x) => (
            <tr key={x.epd + [...x.played.keys()].join()}>
              <td>{x.tally.games}</td><td>{what(x)}</td><td>{res(x.tally)}</td><td className="muted">{x.lastDate ?? '—'}</td>
              <td><button className="link" onClick={() => onOpenAt(x.epd)}>ver en el árbol</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {spots.length > 8 && <button className="link" onClick={() => setAll(!all)}>{all ? 'ver menos' : `ver las ${spots.length}`}</button>}
    </>
  );
}
