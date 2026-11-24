import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { numero } from '../i18n';
import { gamesFacets, statsProgress, statsSummary, studySummary, type ProgressRow, type StatsFilters, type StatsSpot, type StatsSummary, type StudySummary, type Tally4 } from '../lib/gamesStore';
import { speedLabel, type Speed } from '../lib/games';
import { epdToFen, listRepertoires, type RepertoireSummary } from '../lib/store';
import { MiniBoard } from './MiniBoard';
import { ProgressChart } from './ProgressChart';
import { PERIODS, bookMoves, periodLabel, periodLabelOf, score, type Period } from '../lib/stats';
import { moveLabel } from './Games';

const ALL: StatsFilters = { account: '', speed: '', source: '', season: '' };
const pct = (t: Tally4) => score(t) ?? '–'; // sobre las partidas con resultado, como en los repertorios
const seasonLabel = (y: number) => `${y}-${String((y + 1) % 100).padStart(2, '0')}`;

/**
 * Estadísticas de todas tus partidas: cómo te va, tu libro en la práctica, dónde
 * fallas tú, lo que te juegan y no tienes, y tu estudio. Todo calculado en el servidor.
 */
export function Stats({ onOpenAt, onTrainAt }: { onOpenAt: (repertoireId: string, epd: string) => void; onTrainAt: (repertoireId: string, epd: string) => void }) {
  const { t } = useTranslation();
  const [filters, setFilters] = useState<StatsFilters>(ALL);
  const [data, setData] = useState<StatsSummary | null>(null);
  const [study, setStudy] = useState<StudySummary | null>(null);
  const [facets, setFacets] = useState<{ accounts: string[]; speeds: Speed[] }>({ accounts: [], speeds: [] });
  const [reps, setReps] = useState<RepertoireSummary[]>([]);
  const [period, setPeriod] = useState<Period>('season');
  const [prog, setProg] = useState<ProgressRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    gamesFacets().then(setFacets).catch(() => {});
    listRepertoires().then(setReps).catch(() => {});
    studySummary().then(setStudy).catch(() => {});
  }, []);
  useEffect(() => {
    let live = true;
    setData(null);
    setError(null);
    statsSummary(filters).then((d) => { if (live) setData(d); }).catch((e) => { if (live) setError(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; };
  }, [filters]);
  // La evolución usa cuenta, ritmo y fuente, pero no la temporada: precisamente se compara en el tiempo.
  const { account, speed, source } = filters;
  useEffect(() => {
    let live = true;
    setProg(null);
    statsProgress({ account, speed, source, season: '' }, period).then((d) => { if (live) setProg(d); }).catch((e) => { if (live) setError(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; };
  }, [account, speed, source, period]);
  const rep = (id: string) => reps.find((r) => r.id === id);
  const set = (k: keyof StatsFilters) => (e: React.ChangeEvent<HTMLSelectElement>) => setFilters({ ...filters, [k]: e.target.value });
  const res = (x: Tally4) => <><span className="ok">+{x.win}</span> ={x.draw} <span className="error">−{x.loss}</span></>;

  const spotRows = (list: StatsSpot[], mine: boolean) => (
    <div className="table-scroll"><table className="stats-table">
      <tbody>
        {list.map((s) => {
          const r = rep(s.repertoire_id);
          const arrows = [...(mine ? s.expected.map((san) => ({ san, brush: 'green' as const })) : []), ...(s.played ? [{ san: s.played, brush: 'red' as const }] : [])];
          return (
            <tr key={s.repertoire_id + s.epd}>
              <td className="board-cell"><MiniBoard fen={epdToFen(s.epd)} orientation={r?.color ?? 'white'} arrows={arrows} /></td>
              <td>
                <strong>{numero(s.games)}</strong> · {r?.name ?? '?'}<br />
                <span className="muted small">{mine
                  ? t('stats.jugaste', { played: s.played ? moveLabel(s.ply, s.played) : '?', book: s.expected.map((e) => moveLabel(s.ply, e)).join(t('partidas.o')) })
                  : t('stats.rivalJugo', { played: s.played ? moveLabel(s.ply, s.played) : '?', book: s.expected.map((e) => moveLabel(s.ply, e)).join(', ') })}</span>
              </td>
              <td className="small">{res(s)}</td>
              <td className="stats-actions">
                <button className="link" onClick={() => onOpenAt(s.repertoire_id, s.epd)}>{t('stats.verArbol')}</button>
                {mine && <button className="link" onClick={() => onTrainAt(s.repertoire_id, s.epd)}>{t('visor.entrenar')}</button>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table></div>
  );

  const maxWeek = Math.max(1, ...(study?.weeks.map((w) => w.reviews) ?? [1]));
  return (
    <section className="stats global-stats">
      <h2>{t('estadisticas.titulo')}</h2>
      <div className="games-filters">
        <select value={filters.speed} onChange={set('speed')}><option value="">{t('partidas.todosRitmos')}</option>{facets.speeds.map((s) => <option key={s} value={s}>{speedLabel(s)}</option>)}</select>
        <select value={filters.account} onChange={set('account')}><option value="">{t('partidas.todasCuentas')}</option>{facets.accounts.map((a) => <option key={a}>{a}</option>)}</select>
        <select value={filters.source} onChange={set('source')}><option value="">{t('estadisticas.todasFuentes')}</option><option value="lichess">Lichess</option><option value="pgn">{t('estadisticas.pgn')}</option></select>
        <select value={filters.season} onChange={set('season')}><option value="">{t('estadisticas.todasTemporadas')}</option>{(data?.seasons ?? []).map((y) => <option key={y} value={y}>{seasonLabel(y)}</option>)}</select>
        {JSON.stringify(filters) !== JSON.stringify(ALL) && <button className="link" onClick={() => setFilters(ALL)}>{t('partidas.quitarFiltros')}</button>}
      </div>
      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="muted">{t('comun.cargando')}</p>}
      {data && data.total.games === 0 && <p className="muted sin-partidas">{t('estadisticas.sinPartidas')}</p>}
      {data && data.total.games > 0 && (<>
        <h3>{t('estadisticas.comoTeVa')}</h3>
        <dl className="stats-cards">
          <div><dt>{t('stats.partidas')}</dt><dd>{numero(data.total.games)}</dd></div>
          <div><dt>{t('stats.resultado')}</dt><dd>{res(data.total)} · {pct(data.total)} %</dd></div>
          {data.total.elo !== null && <div><dt>{t('stats.eloRival')}</dt><dd>{numero(data.total.elo)}</dd></div>}
          {data.total.book !== null && <div><dt>{t('estadisticas.enLibro')}</dt><dd>{t('estadisticas.jugadasMedia', { n: numero(bookMoves(data.total.book), { maximumFractionDigits: 1 }) })}</dd></div>}
        </dl>
        <div className="table-scroll"><table className="stats-table">
          <thead><tr><th></th><th>{t('stats.partidas')}</th><th>{t('stats.resultado')}</th><th>{t('stats.puntuacion')}</th></tr></thead>
          <tbody>
            {data.byColor.map((x) => <tr key={x.key}><td>{x.key === 'white' ? t('estadisticas.conBlancas') : t('estadisticas.conNegras')}</td><td>{numero(x.games)}</td><td>{res(x)}</td><td>{pct(x)} %</td></tr>)}
            {data.bySpeed.map((x) => <tr key={x.key}><td>{speedLabel(x.key)}</td><td>{numero(x.games)}</td><td>{res(x)}</td><td>{pct(x)} %</td></tr>)}
          </tbody>
        </table></div>
        <h3>{t('stats.mejoras')}</h3>
        <div className="games-filters">
          {PERIODS.map((p) => (
            <button key={p} className={p === period ? 'primary' : ''} onClick={() => setPeriod(p)}>{periodLabel(p)}</button>
          ))}
        </div>
        {!prog ? (error ? null : <p className="muted">{t('comun.cargando')}</p>) : prog.length < 2 ? (
          <p className="muted sin-periodos">{speed ? t(`stats.faltanPeriodosRitmo.${period}`) : t(`stats.faltanPeriodos.${period}`)}</p>
        ) : (
          <div className="pcharts">
            <ProgressChart title={t('stats.gTeSaliste')} hint={t('stats.gTeSalisteHint')} unit=" %" max={100}
              points={prog.map((p) => ({ label: periodLabelOf(p.key, period), value: p.mine_pct ?? undefined, n: p.games }))} />
            <ProgressChart title={t('stats.gEnLibro')} hint={t('stats.gEnLibroHint')}
              points={prog.map((p) => ({ label: periodLabelOf(p.key, period), value: p.book ?? undefined, n: p.games }))} />
            <ProgressChart title={t('stats.gPuntuacion')} hint={t('stats.gPuntuacionHint')} unit=" %" max={100}
              points={prog.map((p) => ({ label: periodLabelOf(p.key, period), value: p.score ?? undefined, n: p.games }))} />
          </div>
        )}

        {data.byRep.length > 0 && (<>
          <h3>{t('estadisticas.tuLibro')}</h3>
          <p className="muted">{t('estadisticas.tuLibroHint')}</p>
          <div className="table-scroll"><table className="stats-table">
            <thead><tr><th>{t('estadisticas.repertorio')}</th><th>{t('stats.partidas')}</th><th>{t('stats.resultado')}</th><th>{t('estadisticas.teSaliste')}</th><th>{t('estadisticas.enLibro')}</th></tr></thead>
            <tbody>{data.byRep.map((x) => (
              <tr key={x.key}><td>{rep(x.key)?.name ?? '?'}</td><td>{numero(x.games)}</td><td>{res(x)}</td>
                <td>{Math.round((100 * x.mine) / x.games)} %</td><td>{x.book !== null ? numero(bookMoves(x.book), { maximumFractionDigits: 1 }) : '–'}</td></tr>
            ))}</tbody>
          </table></div>
        </>)}

        {data.mine.length > 0 && (<>
          <h3>{t('estadisticas.dondeFallas')}</h3>
          <p className="muted">{t('estadisticas.dondeFallasHint')}</p>
          {spotRows(data.mine, true)}
        </>)}
        {data.gaps.length > 0 && (<>
          <h3>{t('estadisticas.teJuegan')}</h3>
          <p className="muted">{t('estadisticas.teJueganHint')}</p>
          {spotRows(data.gaps, false)}
        </>)}
      </>)}

      {study && (<>
        <h3>{t('estadisticas.tuEstudio')}</h3>
        <dl className="stats-cards">
          <div><dt>{t('estadisticas.aprendidas')}</dt><dd>{numero(study.learned)}</dd></div>
          <div><dt>{t('estadisticas.aprendiendo')}</dt><dd>{numero(study.learning)}</dd></div>
          <div><dt>{t('estadisticas.repasos12')}</dt><dd>{numero(study.weeks.reduce((n, w) => n + w.reviews, 0))}</dd></div>
        </dl>
        {study.weeks.length > 0 && (
          <div className="week-bars" role="img" aria-label={t('estadisticas.repasosSemana')}>
            {study.weeks.map((w) => (
              <div key={w.week} className="week-bar" title={t('estadisticas.semana', { week: w.week, n: w.reviews, ok: w.good })}>
                <div style={{ height: `${(100 * w.reviews) / maxWeek}%` }}><div style={{ height: `${w.reviews ? (100 * w.good) / w.reviews : 0}%` }} /></div>
                <span>{w.week.slice(5).split('-').reverse().join('/')}</span>
              </div>
            ))}
          </div>
        )}
      </>)}
    </section>
  );
}
