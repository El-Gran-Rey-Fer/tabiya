import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { numero } from '../i18n';
import {
  gamesFacets, statsProgress, statsSummary, studySummary, uncoveredSummary, usePositionsProgress,
  type ProgressRow, type StatsFilters, type StatsSpot, type StatsSummary, type StudySummary, type Tally4, type UncoveredRow,
} from '../lib/gamesStore';
import { speedLabel, type Speed } from '../lib/games';
import { epdToFen, listRepertoires, loadRepertoire, type RepertoireSummary } from '../lib/store';
import type { Repertoire } from '../lib/repertoire';
import { buildTree, lineText, type Tree } from '../lib/tree';
import { loadOpenings } from '../lib/openings';
import { avgElo, bookMoves, openingsTable, PERIODS, periodLabel, periodLabelOf, score, type Period } from '../lib/stats';
import { fmtSan } from '../lib/notation';
import { MiniBoard, type MiniArrow } from './MiniBoard';
import { ProgressChart } from './ProgressChart';
import { UncoveredTable } from './Uncovered';
import { Skeleton } from './Skeleton';
import { statsPlan, type SectionId, type SectionState } from '../lib/statsLayout';
import { moveLabel, msg } from './Cuentas';
import { useOpenAt } from './PickRepertoire';

const ALL: StatsFilters = { account: '', speed: '', source: '', season: '', repertoire: '' };
const seasonLabel = (y: number) => `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
const pct = (n: number, d: number, none: string) => (d ? `${Math.round((n / d) * 100)} %` : none);

/**
 * Estadísticas de tus partidas y de tu estudio. Es la misma pantalla y el mismo cálculo (en el
 * servidor) para todos tus repertorios y para cada uno: el repertorio es un filtro más. Dentro de un
 * repertorio (`repertoire`) ya viene filtrado por él; en el menú se elige en el desplegable.
 */
export function Stats({ repertoire, onOpenAt, onTrainAt }: {
  repertoire?: { id: string; rep: Repertoire };
  onOpenAt: (repertoireId: string, epd: string) => void;
  onTrainAt?: (repertoireId: string, epd: string) => void;
}) {
  const { t } = useTranslation();
  const fixed = repertoire?.id;
  const none = t('comun.sinDato');
  const [filters, setFilters] = useState<StatsFilters>(ALL);
  const rid = fixed ?? filters.repertoire ?? '';
  const [period, setPeriod] = useState<Period>('season');
  const [data, setData] = useState<StatsSummary | null>(null);
  const [prog, setProg] = useState<ProgressRow[] | null>(null);
  const [study, setStudy] = useState<StudySummary | null>(null);
  const [uncovered, setUncovered] = useState<UncoveredRow[] | null>(null);
  const [facets, setFacets] = useState<{ accounts: string[]; speeds: Speed[] }>({ accounts: [], speeds: [] });
  const [reps, setReps] = useState<RepertoireSummary[]>([]);
  const [namesReady, setNamesReady] = useState(false);
  const [loaded, setLoaded] = useState<Map<string, { rep: Repertoire; tree: Tree }>>(new Map());
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const requested = useRef(new Set<string>());
  const progKey = useRef('');
  // Cada petición guarda su propio error: uno que falla no se queda al cambiar solo otra cosa.
  const [errs, setErrs] = useState<Record<string, string | null>>({});
  const setErr = (k: string, v: string | null) => setErrs((e) => (e[k] === v ? e : { ...e, [k]: v }));
  const error = Object.values(errs).find((v) => v) ?? null;
  const [seasons, setSeasons] = useState<number[]>([]);

  // Al abrir la pantalla se empieza arriba. Antes la pantalla cargaba corta y el navegador recortaba el
  // desplazamiento que traías de la anterior; con los huecos reservados ya es alta desde el principio y se quedaba abajo.
  useLayoutEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }); }, []);

  useEffect(() => {
    gamesFacets().then(setFacets).catch(() => {});
    listRepertoires().then(setReps).catch((e) => setErr('reps', msg(e)));
    // Sin los nombres, las aperturas salen "sin nombre": mejor eso que quedarse esperando.
    loadOpenings().catch(() => {}).finally(() => setNamesReady(true));
  }, []);

  const { account, speed, source, season } = filters;
  // Mientras se rellenan las posiciones de las partidas antiguas, los datos se recargan solos: sin vaciar la pantalla ni saltar.
  const fill = usePositionsProgress();
  const dataKey = JSON.stringify([account, speed, source, season, rid]);
  const shownKey = useRef('');
  useEffect(() => {
    let live = true;
    const silent = shownKey.current === dataKey; // mismos filtros: solo se refrescan los datos
    if (!silent) { setData(null); setErr('resumen', null); }
    statsSummary({ account, speed, source, season, repertoire: rid })
      .then((d) => { if (live) { shownKey.current = dataKey; setData(d); setSeasons(d.seasons); setErr('resumen', null); } })
      .catch((e) => { if (live) setErr('resumen', msg(e)); });
    return () => { live = false; };
  }, [account, speed, source, season, rid, dataKey, fill.reloads]);
  // La evolución usa cuenta, ritmo, fuente y repertorio, pero no la temporada: precisamente se compara en el tiempo.
  useEffect(() => {
    let live = true;
    const key = JSON.stringify([account, speed, source, rid, period]);
    if (progKey.current !== key) { setProg(null); setErr('evolucion', null); }
    statsProgress({ account, speed, source, repertoire: rid }, period)
      .then((d) => { if (live) { progKey.current = key; setProg(d); setErr('evolucion', null); } })
      .catch((e) => { if (live) setErr('evolucion', msg(e)); });
    return () => { live = false; };
  }, [account, speed, source, rid, period, fill.reloads]);
  useEffect(() => {
    let live = true;
    setStudy(null);
    setErr('estudio', null);
    studySummary({ repertoire: rid }).then((d) => { if (live) setStudy(d); }).catch((e) => { if (live) setErr('estudio', msg(e)); });
    return () => { live = false; };
  }, [rid]);
  useEffect(() => {
    let live = true;
    setUncovered(null);
    setErr('nocubres', null);
    uncoveredSummary({ repertoire: rid }).then((d) => { if (live) setUncovered(d); }).catch((e) => { if (live) setErr('nocubres', msg(e)); });
    return () => { live = false; };
  }, [rid]);

  // Los árboles de los repertorios: dentro de uno ya lo tenemos; en el menú se cargan los que hacen falta
  // para poner nombre a las aperturas y para lo que no cubres.
  // Depende del repertorio y no del objeto que se pasa (nuevo en cada pintado): si no, se rehacía el árbol y la descarga de Lichess.
  const fixedEntry = useMemo(() => (repertoire ? { rep: repertoire.rep, tree: buildTree(repertoire.rep) } : undefined), [repertoire?.id, repertoire?.rep]); // eslint-disable-line react-hooks/exhaustive-deps
  const entryOf = (id: string) => (id === fixed ? fixedEntry : loaded.get(id));
  const needed = useMemo(() => [...new Set([
    ...(data?.openings.map((o) => o.repertoire_id) ?? []), ...(study?.hardest.map((h) => h.repertoire_id) ?? []),
    ...(uncovered?.flatMap((u) => (u.repertoire_id ? [u.repertoire_id] : [])) ?? []), ...(rid ? [rid] : []),
  ])], [data, study, uncovered, rid]);
  useEffect(() => {
    for (const id of needed) {
      if (id === fixed || requested.current.has(id)) continue;
      requested.current.add(id);
      loadRepertoire(id).then((r) => setLoaded((m) => new Map(m).set(id, { rep: r.repertoire, tree: buildTree(r.repertoire) })))
        .catch(() => setFailed((f) => new Set(f).add(id)));
    }
  }, [needed, fixed]);
  // Con un árbol que no carga, esas aperturas salen "sin nombre" en lugar de dejar la tabla esperando.
  const treesReady = namesReady && needed.every((id) => entryOf(id) || failed.has(id));
  const openings = useMemo(
    () => (data && treesReady ? openingsTable(data.openings, (id) => entryOf(id)?.tree, data.openings_other) : null),
    [data, treesReady, loaded, fixedEntry], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // La línea hasta una posición, para saber de qué posición se habla (si el árbol está cargado).
  const lineOf = (id: string, epd: string) => {
    const tree = entryOf(id)?.tree;
    const node = tree?.canonical.get(epd);
    return tree === undefined || node === undefined ? '' : node === '' ? t('stats.posInicial') : lineText(tree, node);
  };

  // La línea y la jugada de cada fila de "lo que no cubres", si el árbol de ese repertorio está cargado.
  const uncoveredText = (id: string, epd: string, san: string) => {
    const tree = entryOf(id)?.tree;
    const node = tree?.canonical.get(epd);
    if (tree === undefined || node === undefined) return undefined;
    const line = node === '' ? '' : `${lineText(tree, node)} `;
    return `${line}${moveLabel(tree.byId.get(node)!.ply + 1, san)}`;
  };

  const repName = (id: string) => reps.find((r) => r.id === id)?.name ?? '?';
  const set = (k: keyof StatsFilters) => (e: React.ChangeEvent<HTMLSelectElement>) => setFilters({ ...filters, [k]: e.target.value });
  const res = (x: Tally4) => <><span className="ok">+{x.win}</span> ={x.draw} <span className="error">−{x.loss}</span></>;
  const sc = (x: Tally4) => score(x) ?? none;
  const filtered = JSON.stringify({ ...filters, repertoire: fixed ? '' : filters.repertoire ?? '' }) !== JSON.stringify(ALL);
  const maxWeek = Math.max(1, ...(study?.weeks.map((w) => w.reviews) ?? [1]));
  const topPlayed = (x: StatsSpot) => Object.entries(x.played).sort((a, b) => b[1] - a[1]);
  const label = (x: StatsSpot, withCount: boolean) =>
    topPlayed(x).map(([san, c]) => `${moveLabel(x.ply, san)}${withCount && c > 1 ? ` (${c})` : ''}`).join(', ');
  const green = (x: StatsSpot): MiniArrow[] => x.expected.map((san) => ({ san, brush: 'green' as const }));
  const red = (x: StatsSpot): MiniArrow[] => topPlayed(x).slice(0, 1).map(([san]) => ({ san, brush: 'red' as const }));

  // Dentro de un repertorio se abre ese; en el menú, la posición puede estar en varios del mismo color: con uno se abre, con varios se pregunta.
  const { go, picker } = useOpenAt({ open: onOpenAt, train: onTrainAt });
  const openSpot = (action: 'open' | 'train', x: StatsSpot) => {
    if (fixed) (action === 'open' ? onOpenAt : onTrainAt)?.(fixed, x.epd);
    else void go(action, x.epd, x.user_color, x.repertoire_id);
  };

  const total = data?.total;
  const withBook = total?.with_book ?? 0;
  const plan = statsPlan({
    games: total ? total.games : null, prog: !!prog, uncovered: !!uncovered, openings: !!openings, study: !!study,
    failed: { resumen: !!errs.resumen, evolucion: !!errs.evolucion, nocubres: !!errs.nocubres, estudio: !!errs.estudio },
  });
  const st = Object.fromEntries(plan.map((p) => [p.id, p.state])) as Record<SectionId, SectionState>;
  return (
    <section className={`stats${fixed ? '' : ' global-stats'}`}>
      {!fixed && <h2>{t('estadisticas.titulo')}</h2>}
      <div className="games-filters">
        {!fixed && (
          <select value={filters.repertoire ?? ''} onChange={set('repertoire')}>
            <option value="">{t('estadisticas.todosRepertorios')}</option>
            {reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        )}
        <select value={speed ?? ''} onChange={set('speed')}><option value="">{t('partidas.todosRitmos')}</option>{facets.speeds.map((s) => <option key={s} value={s}>{speedLabel(s)}</option>)}</select>
        <select value={account ?? ''} onChange={set('account')}><option value="">{t('partidas.todasCuentas')}</option>{facets.accounts.map((a) => <option key={a}>{a}</option>)}</select>
        <select value={source ?? ''} onChange={set('source')}><option value="">{t('estadisticas.todasFuentes')}</option><option value="lichess">Lichess</option><option value="pgn">{t('estadisticas.pgn')}</option></select>
        <select value={season ?? ''} onChange={set('season')}><option value="">{t('estadisticas.todasTemporadas')}</option>{[...new Set([...(season ? [Number(season)] : []), ...seasons])].sort((a, b) => b - a).map((y) => <option key={y} value={y}>{seasonLabel(y)}</option>)}</select>
        {filtered && <button className="link" onClick={() => setFilters(ALL)}>{t('partidas.quitarFiltros')}</button>}
      </div>
      {fill.running && <p className="muted preparando">{t('partidas.preparando', { done: fill.done, total: fill.total })}</p>}
      {fill.error && <p className="error">{fill.error}</p>}
      {error && <p className="error">{error}</p>}
      {/* Un solo aviso de carga, para lectores de pantalla: los esqueletos no se repiten ni empujan nada. */}
      {!error && plan.some((p) => p.state === 'skeleton') && <span className="sr-only" role="status">{t('comun.cargando')}</span>}
      {data && total && total.games === 0 && <p className="muted sin-partidas">{t('estadisticas.sinPartidas')}</p>}

      {/* Las secciones, siempre en este orden y con su título desde el primer pintado (ver statsLayout.ts). */}
      {st.comoTeVa !== 'none' && <>
        <h3>{t('estadisticas.comoTeVa')}</h3>
        {!data || !total ? <Skeleton kind="cards" /> : (
          <div className="stats-resumen">
            <dl className="stats-cards">
              <div><dt>{t('stats.partidas')}</dt><dd>{numero(total.games)}</dd></div>
              <div><dt>{t('stats.resultado')}</dt><dd>{res(total)} · {sc(total)} %</dd></div>
              <div><dt>{t('stats.eloRival')}</dt><dd>{avgElo(total.elo_sum, total.elo_n) ?? none}</dd></div>
              {withBook > 0 && <>
                <div><dt>{t('stats.enLibro')}</dt><dd>{t('stats.enLibroValor', { value: numero(bookMoves(total.book_plies / withBook), { maximumFractionDigits: 1 }) })}</dd></div>
                <div><dt>{t('stats.teSaliste')}</dt><dd>{numero(total.mine)} ({pct(total.mine, withBook, none)})</dd></div>
                <div><dt>{t('stats.seSalio')}</dt><dd>{numero(total.gap)} ({pct(total.gap, withBook, none)})</dd></div>
                <div><dt>{t('stats.finPrep')}</dt><dd>{numero(total.end)} ({pct(total.end, withBook, none)})</dd></div>
                <div><dt>{t('stats.dentro')}</dt><dd>{numero(total.inside)} ({pct(total.inside, withBook, none)})</dd></div>
              </>}
            </dl>
            <div className="table-scroll"><table className="stats-table">
              <thead><tr><th></th><th>{t('stats.partidas')}</th><th>{t('stats.resultado')}</th><th>{t('stats.puntuacion')}</th></tr></thead>
              <tbody>
                {data.byColor.map((x) => <tr key={x.key}><td>{x.key === 'white' ? t('estadisticas.conBlancas') : t('estadisticas.conNegras')}</td><td>{numero(x.games)}</td><td>{res(x)}</td><td>{sc(x)} %</td></tr>)}
                {data.bySpeed.map((x) => <tr key={x.key}><td>{speedLabel(x.key)}</td><td>{numero(x.games)}</td><td>{res(x)}</td><td>{sc(x)} %</td></tr>)}
              </tbody>
            </table></div>
          </div>
        )}
      </>}

      {st.evolucion !== 'none' && <>
        <h3>{t('stats.mejoras')}</h3>
        <div className="games-filters">
          {PERIODS.map((p) => (
            <button key={p} className={p === period ? 'primary' : ''} onClick={() => setPeriod(p)}>{periodLabel(p)}</button>
          ))}
          <span className="muted">{t('stats.huecos')}</span>
        </div>
        {st.evolucion === 'skeleton' ? <Skeleton kind="evolucion" /> : !prog ? null : prog.length < 2 ? (
          <p className="muted sin-periodos">{speed ? t(`stats.faltanPeriodosRitmo.${period}`) : t(`stats.faltanPeriodos.${period}`)}</p>
        ) : (
          <div className="pcharts">
            <ProgressChart title={t('stats.gTeSaliste')} hint={t('stats.gTeSalisteHint')} unit=" %" max={100}
              points={prog.map((p) => ({ label: periodLabelOf(p.key, period), value: p.mine_pct ?? undefined, n: p.games }))} />
            <ProgressChart title={t('stats.gEnLibro')} hint={t('stats.gEnLibroHint')}
              points={prog.map((p) => ({ label: periodLabelOf(p.key, period), value: p.book_plies === null ? undefined : Math.round(bookMoves(p.book_plies) * 10) / 10, n: p.games }))} />
            <ProgressChart title={t('stats.gPuntuacion')} hint={t('stats.gPuntuacionHint')} unit=" %" max={100}
              points={prog.map((p) => ({ label: periodLabelOf(p.key, period), value: score(p), n: p.games }))} />
          </div>
        )}
      </>}

      {st.dondeSales !== 'none' && (
        <SpotTable title={t('stats.dondeSales')} hint={t('stats.dondeSalesHint')} spots={data?.mine ?? null} total={data?.counts.mine ?? 0} onOpenSpot={openSpot} canTrain={!!onTrainAt}
          arrows={(x) => [...green(x), ...red(x)]}
          what={(x) => t('stats.jugaste', { played: label(x, true), book: x.expected.map((e) => moveLabel(x.ply, e)).join(t('partidas.o')) })} />
      )}
      {st.faltaLibro !== 'none' && (
        <SpotTable title={t('stats.faltaLibro')} hint={t('stats.faltaLibroHint')} spots={data?.gaps ?? null} total={data?.counts.gaps ?? 0} onOpenSpot={openSpot}
          arrows={red}
          what={(x) => t('stats.rivalJugo', { played: label(x, false), book: x.expected.map((e) => moveLabel(x.ply, e)).join(', ') })} />
      )}
      {st.acabaPrep !== 'none' && (
        <SpotTable title={t('stats.acabaPrep')} hint={t('stats.acabaPrepHint')} spots={data?.ends ?? null} total={data?.counts.ends ?? 0} onOpenSpot={openSpot}
          arrows={red}
          what={(x) => t('stats.luegoSeJugo', { played: label(x, true) })} />
      )}

      {st.noCubres !== 'none' && <UncoveredTable rows={uncovered} textOf={uncoveredText} repName={repName} showRep={!rid} onOpenAt={onOpenAt} />}

      {st.porApertura !== 'none' && <>
        <h3>{t('stats.porApertura')}</h3>
        {!openings ? <Skeleton kind="openings" /> : (
          <div className="table-scroll"><table className="stats-table">
            <thead><tr><th>{t('stats.apertura')}</th><th>{t('stats.partidas')}</th><th>{t('stats.resultado')}</th><th>{t('stats.puntuacion')}</th><th>{t('stats.eloRival')}</th></tr></thead>
            <tbody>
              {openings.map((o) => (
                <tr key={o.name}><td>{o.name}</td><td>{numero(o.games)}</td><td>{res(o)}</td><td>{sc(o)} %</td><td>{avgElo(o.eloSum, o.eloN) ?? none}</td></tr>
              ))}
            </tbody>
          </table></div>
        )}
      </>}

      {st.cuestan !== 'none' && <>
        <h3>{t('stats.cuestan')}</h3>
        {!study ? <Skeleton kind="boardTable" /> : study.hardest.length === 0 ? <p className="muted">{t('stats.sinFallos')}</p> : (
          <div className="table-scroll"><table className="stats-table">
            <thead><tr><th></th><th>{t('stats.posicion')}</th><th>{t('stats.fallos')}</th><th>{t('stats.intentos')}</th><th></th></tr></thead>
            <tbody>
              {study.hardest.map((h) => (
                <tr key={h.repertoire_id + h.epd + h.to_epd}>
                  <td className="board-cell"><MiniBoard fen={epdToFen(h.epd)} orientation={h.color} arrows={[{ san: h.san, brush: 'green' }]} /></td>
                  <td>{lineOf(h.repertoire_id, h.epd) && `${lineOf(h.repertoire_id, h.epd)} → `}<strong>{fmtSan(h.san)}</strong>{!rid && <><br /><span className="muted small">{repName(h.repertoire_id)}</span></>}</td>
                  <td>{numero(h.failures)} ({pct(h.failures, h.attempts, none)})</td><td>{numero(h.attempts)}</td>
                  <td><button className="link" onClick={() => onOpenAt(h.repertoire_id, h.epd)}>{t('stats.ver')}</button></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </>}

      {st.estudio !== 'none' && <>
        <h3>{t('estadisticas.tuEstudio')}</h3>
        {!study ? <Skeleton kind="study" /> : <>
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
        </>}
      </>}
      {picker}
    </section>
  );
}

function SpotTable({ title, hint, spots, total, what, onOpenSpot, canTrain, arrows }: {
  title: string; hint: string;
  /** null: aún cargando (esqueleto con su título); vacía: sin sección */
  spots: StatsSpot[] | null; total: number; what: (s: StatsSpot) => React.ReactNode;
  /** Abrir o entrenar la posición de una fila (quien la recibe decide a qué repertorio) */
  onOpenSpot: (action: 'open' | 'train', spot: StatsSpot) => void; canTrain?: boolean;
  /** Flechas en el tablero de cada fila */
  arrows: (s: StatsSpot) => MiniArrow[];
}) {
  const { t } = useTranslation();
  if (spots && spots.length === 0) return null;
  return (
    <>
      <h3>{title}</h3>
      <p className="muted">{hint}</p>
      {!spots ? <Skeleton kind="boardTable" /> : <div className="table-scroll"><table className="stats-table">
        <thead><tr><th></th><th>{t('stats.veces')}</th><th>{t('stats.quePaso')}</th><th>{t('stats.resultado')}</th><th>{t('stats.ultima')}</th><th></th></tr></thead>
        <tbody>
          {spots.map((x) => (
            <tr key={`${x.kind}|${x.user_color}|${x.epd}|${Object.keys(x.played).join()}`}>
              <td className="board-cell"><MiniBoard fen={epdToFen(x.epd)} orientation={x.user_color} arrows={arrows(x)} /></td>
              <td>{numero(x.games)}</td>
              <td>{what(x)}</td>
              <td className="small"><span className="ok">+{x.win}</span> ={x.draw} <span className="error">−{x.loss}</span></td>
              <td className="muted">{x.last ?? t('comun.sinDato')}</td>
              <td className="stats-actions">
                <button className="link" onClick={() => onOpenSpot('open', x)}>{t('stats.verArbol')}</button>
                {x.kind === 'mine' && canTrain && <button className="link" onClick={() => onOpenSpot('train', x)}>{t('visor.entrenar')}</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>}
      {spots && total > spots.length && <p className="muted small">{t('stats.mostradas', { count: spots.length, total })}</p>}
    </>
  );
}
