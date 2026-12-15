import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { numero } from '../i18n';
import {
  gamesFacets, refreshGameExits, refreshUncovered, statsCard, statsProgress, statsSummary, studyStreak, type StudyStreak, studySummary, uncoveredSummary, usePositionsProgress,
  type ProgressRow, type StatsFilters, type StatsSpot, type StatsSummary, type StudySummary, type UncoveredRow,
} from '../lib/gamesStore';
import { speedLabel, type Speed } from '../lib/games';
import { epdToFen, listRepertoires, loadRepertoire, type RepertoireSummary } from '../lib/store';
import type { Repertoire } from '../lib/repertoire';
import { buildTree, lineText, type Tree } from '../lib/tree';
import { loadOpenings } from '../lib/openings';
import { bookAccuracy, miniLinea, openingOf, openingsTable, overPerformance, PERIODS, periodLabel, periodLabelOf, score, type Period, type StatsCard } from '../lib/stats';
import { puntuacion, salidasImportantes } from '../lib/salidasImportantes';
import { fmtSan } from '../lib/notation';
import { MiniBoard, type MiniArrow } from './MiniBoard';
import { ProgressChart } from './ProgressChart';
import { UncoveredTable } from './Uncovered';
import { Skeleton } from './Skeleton';
import { shouldContinueExits, shouldRefreshExits, statsPlan, type SectionId, type SectionState, type Tab } from '../lib/statsLayout';
import { FailBar, ScoreBar, StackBar } from './StatsBlocks';
import { moveLabel, msg } from './Cuentas';
import { useOpenAt } from './PickRepertoire';

const ALL: StatsFilters = { account: '', speed: '', source: '', season: '', repertoire: '' };
const seasonLabel = (y: number) => `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
/** Cuántas tarjetas de repertorio se piden a la vez: las cuentas con casi 10 000 partidas no aguantan todas de golpe. */
const CARD_BATCH = 2;
const TABS: Tab[] = ['partidas', 'estudio'];

/**
 * Estadísticas de tus partidas y de tu estudio, en dos pestañas. Es la misma pantalla y el mismo cálculo
 * (en el servidor) para todos tus repertorios y para cada uno: el repertorio es un filtro más. Dentro de un
 * repertorio (`repertoire`) ya viene filtrado por él; en el menú se elige en el desplegable de Filtros.
 * Cada pestaña pide sus datos al abrirse y los conserva en memoria al cambiar de pestaña.
 */
export function Stats({ repertoire, onOpenAt, onTrainAt }: {
  repertoire?: { id: string; rep: Repertoire };
  onOpenAt: (repertoireId: string, epd: string) => void;
  onTrainAt?: (repertoireId: string, epd: string) => void;
}) {
  const { t } = useTranslation();
  const fixed = repertoire?.id;
  const none = t('comun.sinDato');
  const [tab, setTab] = useState<Tab>('partidas');
  const [showFilters, setShowFilters] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ partidas: null, estudio: null });
  const [filters, setFilters] = useState<StatsFilters>(ALL);
  const rid = fixed ?? filters.repertoire ?? '';
  const [period, setPeriod] = useState<Period>('month');
  const [data, setData] = useState<StatsSummary | null>(null);
  const [prog, setProg] = useState<ProgressRow[] | null>(null);
  const [study, setStudy] = useState<StudySummary | null>(null);
  const [streak, setStreak] = useState<StudyStreak | null | undefined>(undefined);
  // Cabecera (precisión en libro) y tarjetas por repertorio; null en una tarjeta = falló esa petición.
  const [head, setHead] = useState<StatsCard | null>(null);
  const [repCards, setRepCards] = useState<Record<string, StatsCard | null>>({});
  // Evolución mensual de cada tarjeta (% de puntos); null = falló, undefined = aún no llega.
  const [repProg, setRepProg] = useState<Record<string, ProgressRow[] | null>>({});
  const headKey = useRef('');
  const repCardsKey = useRef('');
  const [uncovered, setUncovered] = useState<UncoveredRow[] | null>(null);
  const [facets, setFacets] = useState<{ accounts: string[]; speeds: Speed[] }>({ accounts: [], speeds: [] });
  const [reps, setReps] = useState<RepertoireSummary[]>([]);
  const [repsReady, setRepsReady] = useState(false);
  const [namesReady, setNamesReady] = useState(false);
  const [loaded, setLoaded] = useState<Map<string, { rep: Repertoire; tree: Tree }>>(new Map());
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const requested = useRef(new Set<string>());
  const progKey = useRef('');
  const uncoveredKey = useRef<string | null>(null);
  const studyKey = useRef<string | null>(null);
  const partidasOpened = useRef(false);
  // Cada petición guarda su propio error: uno que falla no se queda al cambiar solo otra cosa.
  const [errs, setErrs] = useState<Record<string, string | null>>({});
  const setErr = (k: string, v: string | null) => setErrs((e) => (e[k] === v ? e : { ...e, [k]: v }));
  const error = Object.values(errs).find((v) => v) ?? null;
  const [seasons, setSeasons] = useState<number[]>([]);
  const onGames = tab === 'partidas';

  // Al abrir la pantalla se empieza arriba. Antes la pantalla cargaba corta y el navegador recortaba el
  // desplazamiento que traías de la anterior; con los huecos reservados ya es alta desde el principio y se quedaba abajo.
  useLayoutEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }); }, []);

  useEffect(() => { listRepertoires().then((l) => { setReps(l); setRepsReady(true); }).catch((e) => { setErr('reps', msg(e)); setRepsReady(true); }); }, []);
  // Lo de Partidas (cuentas, ritmos y nombres de las aperturas) se pide la primera vez que se abre esa pestaña.
  useEffect(() => {
    if (!onGames || partidasOpened.current) return;
    partidasOpened.current = true;
    gamesFacets().then(setFacets).catch(() => {});
    // Sin los nombres, las aperturas salen "sin nombre": mejor eso que quedarse esperando.
    loadOpenings().catch(() => {}).finally(() => setNamesReady(true));
  }, [onGames]);

  const { account, speed, source, season } = filters;
  // Mientras se rellenan las posiciones de las partidas antiguas, los datos se recargan solos: sin vaciar la pantalla ni saltar.
  const fill = usePositionsProgress();
  const dataKey = JSON.stringify([account, speed, source, season, rid]);
  const shownKey = useRef('');
  // Salidas guardadas del libro: se recalculan como mucho una vez por tanda (montaje o cambio de fill.reloads).
  const exitsAttempt = useRef<number | null>(null);
  const [refreshingExits, setRefreshingExits] = useState(false);
  // Progreso de la tanda actual: partidas ya calculadas y total (calculadas + pendientes). Null hasta la primera respuesta.
  const [exitsProgress, setExitsProgress] = useState<{ done: number; total: number } | null>(null);
  const [exitsTick, setExitsTick] = useState(0);
  useEffect(() => {
    if (!onGames) return;
    let live = true;
    const silent = shownKey.current === dataKey; // mismos filtros: solo se refrescan los datos
    if (!silent) { setData(null); setErr('resumen', null); }
    statsSummary({ account, speed, source, season, repertoire: rid })
      .then((d) => {
        if (!live) return;
        shownKey.current = dataKey; setData(d); setSeasons(d.seasons); setErr('resumen', null);
        if (shouldRefreshExits(d.stale, exitsAttempt.current, fill.reloads)) {
          exitsAttempt.current = fill.reloads;
          setRefreshingExits(true); setErr('salidas', null);
          setExitsProgress(null);
          void (async () => {
            let done = 0;
            try {
              // Por tandas: cada llamada calcula unas cuantas partidas y dice cuántas quedan.
              for (let round = 1; ; round++) {
                const b = await refreshGameExits();
                done = b.restart ? 0 : done + b.computed;
                setExitsProgress({ done, total: done + b.remaining });
                if (!shouldContinueExits(b, round)) break;
              }
              setExitsTick((n) => n + 1); // recarga en silencio resumen y evolución
            } catch (e) {
              setErr('salidas', msg(e));
              // Lo ya calculado está guardado: se recarga el resumen para enseñarlo en vez de dejar el de antes.
              if (done > 0) setExitsTick((n) => n + 1);
            } finally { setRefreshingExits(false); setExitsProgress(null); }
          })();
        }
      })
      .catch((e) => { if (live) setErr('resumen', msg(e)); });
    return () => { live = false; };
  }, [onGames, account, speed, source, season, rid, dataKey, fill.reloads, exitsTick]);
  // La evolución usa cuenta, ritmo, fuente y repertorio, pero no la temporada: precisamente se compara en el tiempo.
  useEffect(() => {
    if (!onGames) return;
    let live = true;
    const key = JSON.stringify([account, speed, source, rid, period]);
    if (progKey.current !== key) { setProg(null); setErr('evolucion', null); }
    statsProgress({ account, speed, source, repertoire: rid }, period)
      .then((d) => { if (live) { progKey.current = key; setProg(d); setErr('evolucion', null); } })
      .catch((e) => { if (live) setErr('evolucion', msg(e)); });
    return () => { live = false; };
  }, [onGames, account, speed, source, rid, period, fill.reloads, exitsTick]);
  // Precisión en libro de la cabecera: sobre lo mismo que el resumen (con el repertorio elegido, si lo hay).
  useEffect(() => {
    if (!onGames) return;
    let live = true;
    const key = JSON.stringify([account, speed, source, season, rid]);
    if (headKey.current !== key) { headKey.current = key; setHead(null); }
    statsCard({ account, speed, source, season, repertoire: rid })
      .then((d) => { if (live) setHead(d); }).catch(() => { if (live) setHead(null); });
    return () => { live = false; };
  }, [onGames, account, speed, source, season, rid, fill.reloads, exitsTick]);
  // Una tarjeta por repertorio (con los filtros, sin el de repertorio), pedidas en tandas pequeñas y sin vaciar al refrescar.
  useEffect(() => {
    if (!onGames || fixed || reps.length === 0) return;
    let live = true;
    const key = JSON.stringify([account, speed, source, season]);
    if (repCardsKey.current !== key) { repCardsKey.current = key; setRepCards({}); setRepProg({}); }
    void (async () => {
      for (let i = 0; i < reps.length; i += CARD_BATCH) {
        // Por tarjeta: primero sus números y después su evolución mensual; como mucho dos peticiones a la vez (una tanda).
        await Promise.all(reps.slice(i, i + CARD_BATCH).map(async (r) => {
          const c = await statsCard({ account, speed, source, season, repertoire: r.id }).catch(() => null);
          if (!live) return;
          setRepCards((m) => ({ ...m, [r.id]: c }));
          const serie = await statsProgress({ account, speed, source, repertoire: r.id }, 'month').catch(() => null);
          if (live) setRepProg((m) => ({ ...m, [r.id]: serie }));
        }));
        if (!live) return;
      }
    })();
    return () => { live = false; };
  }, [onGames, fixed, reps, account, speed, source, season, fill.reloads, exitsTick]);
  // Lo que no cubres es de Partidas; el estudio, de Estudio. Al volver a una pestaña con el mismo repertorio se queda lo que había.
  // Se enseña lo guardado. Si no está al día se recalcula, pero solo cuando el resumen y la evolución ya han
  // llegado y no se están refrescando las salidas, para no competir con ellos por el tiempo del servidor.
  const [uncoveredStale, setUncoveredStale] = useState(false);
  const [uncoveredTick, setUncoveredTick] = useState(0);
  const uncoveredTried = useRef<string | null>(null);
  const ridNow = useRef<string>('');
  useEffect(() => { ridNow.current = rid; }, [rid]);
  useEffect(() => {
    if (!onGames) return;
    let live = true;
    if (uncoveredKey.current !== rid) { setUncovered(null); setUncoveredStale(false); uncoveredTried.current = null; setErr('nocubres', null); }
    uncoveredSummary({ repertoire: rid }).then((d) => {
      if (!live) return;
      uncoveredKey.current = rid; setUncovered(d.rows === null && uncoveredTried.current === rid ? [] : d.rows); setUncoveredStale(d.stale || d.rows === null); setErr('nocubres', null);
    }).catch((e) => { if (live) setErr('nocubres', msg(e)); });
    return () => { live = false; };
  }, [onGames, rid, uncoveredTick]);
  useEffect(() => {
    if (!onGames || !uncoveredStale || !(data || errs.resumen) || !(prog || errs.evolucion) || refreshingExits) return;
    const key = rid ?? '';
    if (uncoveredTried.current === key) return; // un solo recálculo por repertorio: sin bucles
    uncoveredTried.current = key;
    refreshUncovered({ repertoire: rid })
      .then(() => { if (ridNow.current === key) { setUncoveredStale(false); setUncoveredTick((n) => n + 1); } })
      .catch((e) => { if (ridNow.current === key) { setUncoveredStale(false); setErr('nocubres', msg(e)); } });
  }, [onGames, uncoveredStale, data, prog, errs.resumen, errs.evolucion, refreshingExits, rid]);
  useEffect(() => {
    if (onGames) return;
    let live = true;
    if (studyKey.current !== rid) { setStudy(null); setErr('estudio', null); }
    studySummary({ repertoire: rid }).then((d) => { if (live) { studyKey.current = rid; setStudy(d); setErr('estudio', null); } })
      .catch((e) => { if (live) setErr('estudio', msg(e)); });
    return () => { live = false; };
  }, [onGames, rid]);

  // La racha es global (no depende del repertorio). Si falla, se oculta sin tocar el resto.
  useEffect(() => {
    if (onGames) return;
    let live = true;
    studyStreak().then((d) => { if (live) setStreak(d); }).catch(() => { if (live) setStreak(null); });
    return () => { live = false; };
  }, [onGames]);

  // "Lo importante": la regla de Fer sobre las filas que ya llegan (dónde te sales y falta en tu libro).
  const imp = useMemo(() => (data ? salidasImportantes([...data.mine, ...data.gaps]) : null), [data]);

  // Los árboles de los repertorios: dentro de uno ya lo tenemos; en el menú se cargan los que hacen falta
  // para poner nombre a las aperturas y para lo que no cubres.
  // Depende del repertorio y no del objeto que se pasa (nuevo en cada pintado): si no, se rehacía el árbol y la descarga de Lichess.
  const fixedEntry = useMemo(() => (repertoire ? { rep: repertoire.rep, tree: buildTree(repertoire.rep) } : undefined), [repertoire?.id, repertoire?.rep]); // eslint-disable-line react-hooks/exhaustive-deps
  const entryOf = (id: string) => (id === fixed ? fixedEntry : loaded.get(id));
  const needed = useMemo(() => [...new Set([
    ...(data?.openings.map((o) => o.repertoire_id) ?? []), ...(imp?.importantes.map((x) => x.repertoire_id) ?? []),
    ...(study?.hardest.map((h) => h.repertoire_id) ?? []),
    ...(uncovered?.flatMap((u) => (u.repertoire_id ? [u.repertoire_id] : [])) ?? []), ...(rid ? [rid] : []),
  ])], [data, imp, study, uncovered, rid]);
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
    () => (data && treesReady ? openingsTable(data.openings, (id) => entryOf(id)?.tree, data.openings_other, (id) => entryOf(id)?.rep) : null),
    [data, treesReady, loaded, fixedEntry], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // La línea hasta una posición, para saber de qué posición se habla (si el árbol está cargado).
  const lineOf = (id: string, epd: string) => {
    const tree = entryOf(id)?.tree;
    const node = tree?.canonical.get(epd);
    return tree === undefined || node === undefined ? '' : node === '' ? t('stats.posInicial') : lineText(tree, node);
  };
  // El nombre de la apertura de una salida, como en la tabla por apertura (según el árbol de su repertorio).
  const nameOf = (x: StatsSpot) => {
    const tree = entryOf(x.repertoire_id)?.tree;
    const name = tree ? openingOf(tree, x.epd, entryOf(x.repertoire_id)?.rep) : t('stats.sinNombre');
    return name === t('stats.sinNombre') ? t('importantes.sinNombre') : name;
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
  // Filtros activos de la pestaña que se ve (en Estudio solo cuenta el repertorio)
  const repFilter = !fixed && !!filters.repertoire;
  const activeFilters = (onGames ? [account, speed, source, season].filter(Boolean).length : 0) + (repFilter ? 1 : 0);
  const hasFilters = onGames || !fixed;
  const clearFilters = () => setFilters(onGames ? ALL : { ...filters, repertoire: '' });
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

  // Pestañas: flechas, inicio y fin mueven la selección (patrón de WAI-ARIA).
  const onTabKey = (e: KeyboardEvent) => {
    const i = TABS.indexOf(tab);
    const next = e.key === 'ArrowRight' ? (i + 1) % TABS.length : e.key === 'ArrowLeft' ? (i + TABS.length - 1) % TABS.length
      : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    setTab(TABS[next]);
    tabRefs.current[TABS[next]]?.focus();
  };

  const total = data?.total;
  const plan = statsPlan({
    tab, games: total ? total.games : null, prog: !!prog, openings: !!openings, study: !!study,
    reps: repsReady, noCards: !!fixed || (repsReady && reps.length === 0),
    failed: { resumen: !!errs.resumen, evolucion: !!errs.evolucion, estudio: !!errs.estudio },
  });
  const st = Object.fromEntries(plan.map((p) => [p.id, p.state])) as Record<SectionId, SectionState>;
  const totalPct = total ? score(total) : undefined;
  const weeksTotal = study?.weeks.reduce((n, w) => n + w.reviews, 0) ?? 0;
  const lastWeek = study?.weeks[study.weeks.length - 1];

  return (
    <section className={`stats${fixed ? '' : ' global-stats'}`}>
      {!fixed && <h2>{t('estadisticas.titulo')}</h2>}
      <div className="stats-bar">
        <div className="stats-tabs" role="tablist" aria-label={t('estadisticas.pestanas')} onKeyDown={onTabKey}>
          {TABS.map((k) => (
            <button key={k} ref={(el) => { tabRefs.current[k] = el; }} role="tab" id={`stats-tab-${k}`} aria-selected={tab === k}
              aria-controls={`stats-panel-${k}`} tabIndex={tab === k ? 0 : -1} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
              {t(`estadisticas.${k}`)}
            </button>
          ))}
        </div>
        {hasFilters && (
          <button className="stats-filtros-btn" aria-expanded={showFilters} aria-controls="stats-filtros" onClick={() => setShowFilters((v) => !v)}>
            {activeFilters ? t('estadisticas.filtrosN', { count: activeFilters }) : t('estadisticas.filtrosTodo')}
          </button>
        )}
      </div>
      {hasFilters && showFilters && (
        <div className="stats-filtros" id="stats-filtros">
          {!fixed && (
            <select aria-label={t('estadisticas.todosRepertorios')} value={filters.repertoire ?? ''} onChange={set('repertoire')}>
              <option value="">{t('estadisticas.todosRepertorios')}</option>
              {reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          )}
          {onGames && <>
            <select aria-label={t('partidas.todosRitmos')} value={speed ?? ''} onChange={set('speed')}><option value="">{t('partidas.todosRitmos')}</option>{facets.speeds.map((s) => <option key={s} value={s}>{speedLabel(s)}</option>)}</select>
            <select aria-label={t('partidas.todasCuentas')} value={account ?? ''} onChange={set('account')}><option value="">{t('partidas.todasCuentas')}</option>{facets.accounts.map((a) => <option key={a}>{a}</option>)}</select>
            <select aria-label={t('estadisticas.todasFuentes')} value={source ?? ''} onChange={set('source')}><option value="">{t('estadisticas.todasFuentes')}</option><option value="lichess">Lichess</option><option value="pgn">{t('estadisticas.pgn')}</option></select>
            <select aria-label={t('estadisticas.todasTemporadas')} value={season ?? ''} onChange={set('season')}><option value="">{t('estadisticas.todasTemporadas')}</option>{[...new Set([...(season ? [Number(season)] : []), ...seasons])].sort((a, b) => b - a).map((y) => <option key={y} value={y}>{seasonLabel(y)}</option>)}</select>
          </>}
          {activeFilters > 0 && <button className="link" onClick={clearFilters}>{t('estadisticas.quitarFiltros')}</button>}
        </div>
      )}
      {onGames && fill.running && <p className="muted preparando">{t('partidas.preparando', { done: fill.done, total: fill.total })}</p>}
      {onGames && <p className="muted salidas-estado" role="status">{refreshingExits ? (exitsProgress && exitsProgress.total > exitsProgress.done ? t('estadisticas.actualizandoSalidasProgreso', exitsProgress) : t('estadisticas.actualizandoSalidas')) : ''}</p>}
      {onGames && fill.error && <p className="error">{fill.error}</p>}
      {error && <p className="error">{error}</p>}
      {errs.salidas && !refreshingExits && (
        <button className="link" onClick={() => { exitsAttempt.current = null; setExitsTick((n) => n + 1); }}>{t('estadisticas.reintentarSalidas')}</button>
      )}
      {/* Un solo aviso de carga, para lectores de pantalla: los esqueletos no se repiten ni empujan nada. */}
      {!error && plan.some((p) => p.state === 'skeleton') && <span className="sr-only" role="status">{t('comun.cargando')}</span>}

      {onGames && (
        <div role="tabpanel" id="stats-panel-partidas" aria-labelledby="stats-tab-partidas">
          {data && total && total.games === 0 && !data.stale && !errs.salidas && !refreshingExits && <p className="muted sin-partidas">{t('estadisticas.sinPartidas')}</p>}

          {/* Las secciones, siempre en este orden y con su título desde el primer pintado (ver statsLayout.ts). */}
          {st.comoTeVa !== 'none' && <>
            <h3>{t('estadisticas.comoTeVa')}</h3>
            {!data || !total ? <Skeleton kind="cards" /> : (
              <dl className="stats-cifras">
                <div><dt>{t('estadisticas.cifraPartidas')}</dt><dd>{numero(total.games)}</dd></div>
                <div><dt>{t('estadisticas.cifraPuntos')}</dt><dd>{totalPct === undefined ? none : `${totalPct} %`}</dd></div>
                <div><dt>{t('estadisticas.cifraPrecision')}</dt><dd>{head && bookAccuracy(head) !== undefined ? `${bookAccuracy(head)} %` : none}</dd></div>
              </dl>
            )}
          </>}

          {st.evolucion !== 'none' && <>
            <h3>{t('stats.mejoras')}</h3>
            <div className="periodo-seg">
              {PERIODS.map((p) => (
                <button key={p} type="button" aria-pressed={p === period} className={p === period ? 'on' : ''} onClick={() => setPeriod(p)}>{periodLabel(p)}</button>
              ))}
            </div>
            {st.evolucion === 'skeleton' ? <Skeleton kind="evolucion" /> : !prog ? null : prog.length < 2 ? (
              <p className="muted sin-periodos">{speed ? t(`stats.faltanPeriodosRitmo.${period}`) : t(`stats.faltanPeriodos.${period}`)}</p>
            ) : (
              <div className="pcharts">
                <ProgressChart title={t(period === 'month' ? 'estadisticas.graficaMes' : 'estadisticas.graficaTrimestre')} leyenda={t('stats.huecos')} unit=" %" max={100}
                  points={prog.map((p) => ({ label: periodLabelOf(p.key, period), value: score(p), n: p.games }))} />
              </div>
            )}
          </>}

          {st.tarjetas !== 'none' && <>
            <h3>{t('estadisticas.porRepertorio')}</h3>
            {st.tarjetas === 'skeleton' ? <Skeleton kind="tarjetas" /> : (['white', 'black'] as const).map((color) => {
              const list = reps.filter((r) => r.color === color).sort((a, b) => a.name.localeCompare(b.name, 'es'));
              if (list.length === 0) return null;
              return (
                <div key={color} className="rep-seccion">
                  <h4>{t(`estadisticas.${color === 'white' ? 'blancas' : 'negras'}`)}</h4>
                  <div className="rep-cards">
                    {list.map((r) => {
                      const c = repCards[r.id];
                      const pts = c ? score(c) : undefined;
                      const acc = c ? bookAccuracy(c) : undefined;
                      const rinde = c ? overPerformance(c) : undefined;
                      const linea = miniLinea(repProg[r.id]);
                      return (
                        <button key={r.id} className={`rep-card${rid === r.id ? ' on' : ''}${c === undefined ? ' ph' : ''}`} aria-pressed={rid === r.id}
                          aria-busy={c === undefined || undefined}
                          onClick={() => setFilters((f) => ({ ...f, repertoire: f.repertoire === r.id ? '' : r.id }))}>
                          <span className="rep-card-name">{r.name}</span>
                          <span className="rep-card-partidas">{!c ? '' : t('estadisticas.tarjetaPartidas', { count: c.games })}</span>
                          <span className="rep-card-pct"><strong>{pts === undefined ? none : `${pts} %`}</strong><span>{t('estadisticas.tarjetaVictorias')}</span></span>
                          <span className="rep-card-precision">{t('estadisticas.tarjetaPrecision', { pct: acc === undefined ? none : acc })}</span>
                          {/* El hueco de 28 px está desde el primer pintado; la línea solo si hay dos meses o más. */}
                          <span className="rep-card-mini">
                            {linea && <svg viewBox="0 0 100 28" width="100%" height="28" aria-hidden="true"><polyline fill="none" stroke="#00819c" strokeWidth={2} points={linea} /></svg>}
                          </span>
                          {/* Pastilla verde o roja según rindas por encima o por debajo; sin Elo, el hueco se queda. */}
                          <span className="rep-card-rinde">
                            {rinde !== undefined && <span className={`rinde-pill ${rinde > 0 ? 'pos' : rinde < 0 ? 'neg' : 'cero'}`}>
                              {t('estadisticas.tarjetaRindes', { x: numero(rinde, { signDisplay: 'exceptZero', minimumFractionDigits: 1, maximumFractionDigits: 1 }) })}
                            </span>}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </>}

          {st.importantes !== 'none' && <>
            <h3>{t('importantes.titulo')}</h3>
            {st.importantes === 'skeleton' || !imp ? <Skeleton kind="importantes" /> : <>
              {imp.importantes.length === 0 ? <p className="muted sin-importantes">{t('importantes.ninguna')}</p> : (
                <ul className="imp-list">
                  {imp.importantes.map((x) => {
                    const p = Math.round((puntuacion(x) ?? 0) * 100);
                    const move = topPlayed(x)[0]?.[0];
                    const nombre = nameOf(x);
                    return (
                      <li key={`${x.kind}|${x.user_color}|${x.epd}|${Object.keys(x.played).join()}`} className="imp-card">
                        <p className="imp-frase">
                          {x.kind === 'mine' ? t('importantes.mine', { name: nombre, n: numero(x.games), pct: p })
                            : move ? t('importantes.gap', { name: nombre, n: numero(x.games), move: moveLabel(x.ply, move), pct: p })
                              : t('importantes.gapSin', { name: nombre, n: numero(x.games), pct: p })}
                        </p>
                        <div className="imp-score"><ScoreBar pct={p} /><span>{p} %</span></div>
                        <div className="imp-actions">
                          {x.kind === 'mine' && onTrainAt && <button className="primary" onClick={() => openSpot('train', x)}>{t('importantes.entrenar')}</button>}
                          <button onClick={() => openSpot('open', x)}>{t('importantes.verArbol')}</button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              {imp.repetidasBien > 0 && <p className="muted imp-mas">{t('importantes.masBien', { count: imp.repetidasBien })}</p>}
            </>}
          </>}

          {st.todas !== 'none' && <>
            <h3 className="todas-titulo">
              <button className="todas-btn" aria-expanded={showAll} aria-controls="stats-todas" onClick={() => setShowAll((v) => !v)}>
                <span>{t('importantes.todas')}</span><span className="muted small">{showAll ? t('importantes.ocultar') : t('importantes.mostrar')}</span>
              </button>
            </h3>
            {showAll && data && (
              <div id="stats-todas" className="stats-todas">
                <SpotTable title={t('stats.dondeSales')} hint={t('stats.dondeSalesHint')} spots={data.mine} total={data.counts.mine} onOpenSpot={openSpot} canTrain={!!onTrainAt}
                  arrows={(x) => [...green(x), ...red(x)]}
                  what={(x) => t('stats.jugaste', { played: label(x, true), book: x.expected.map((e) => moveLabel(x.ply, e)).join(t('partidas.o')) })} />
                <SpotTable title={t('stats.faltaLibro')} hint={t('stats.faltaLibroHint')} spots={data.gaps} total={data.counts.gaps} onOpenSpot={openSpot}
                  arrows={red}
                  what={(x) => t('stats.rivalJugo', { played: label(x, false), book: x.expected.map((e) => moveLabel(x.ply, e)).join(', ') })} />
                <SpotTable title={t('stats.acabaPrep')} hint={t('stats.acabaPrepHint')} spots={data.ends} total={data.counts.ends} onOpenSpot={openSpot}
                  arrows={red}
                  what={(x) => t('stats.luegoSeJugo', { played: label(x, true) })} />
                {(!errs.nocubres || uncovered) && <UncoveredTable rows={uncovered} textOf={uncoveredText} repName={repName} showRep={!rid} onOpenAt={onOpenAt} />}
              </div>
            )}
          </>}

          {st.porApertura !== 'none' && <>
            <h3>{t('stats.porApertura')}</h3>
            {!openings ? <Skeleton kind="openings" /> : (
              <ul className="obars">
                {openings.map((o) => {
                  const p = score(o);
                  return (
                    <li key={o.name} className="obar">
                      <span className="obar-name">{o.name}</span>
                      <ScoreBar pct={p} />
                      <span className="obar-val"><strong>{p === undefined ? none : `${p} %`}</strong> <span className="muted small">{t('grafico.partidas', { count: o.games })}</span></span>
                    </li>
                  );
                })}
              </ul>
            )}
          </>}
        </div>
      )}

      {!onGames && (
        <div role="tabpanel" id="stats-panel-estudio" aria-labelledby="stats-tab-estudio">
          {/* Mientras llega el dato se pinta el mismo bloque con valores vacíos (clase ph): así ocupa
              exactamente lo que ocupará y lo de debajo no se mueve. La línea "estudia hoy" tiene su alto reservado. */}
          {(streak === undefined || streak) && <div className={`stats-racha${streak === undefined ? ' ph' : ''}`} aria-busy={streak === undefined || undefined}>
            <dl className="stats-cards">
              <div><dt>{t('estadisticas.rachaActual')}</dt><dd>{t('estadisticas.rachaDias', { count: streak?.current ?? 0 })}</dd></div>
              <div><dt>{t('estadisticas.mejorRacha')}</dt><dd>{t('estadisticas.rachaDias', { count: streak?.best ?? 0 })}</dd></div>
            </dl>
            <p className="muted small estudia-hoy">{streak && streak.current > 0 && !streak.today ? t('estadisticas.estudiaHoy') : ''}</p>
          </div>}
          {st.progreso !== 'none' && <>
            <h3>{t('estadisticas.tuProgreso')}</h3>
            {(() => {
              const s = study ?? EMPTY_STUDY;
              return (
                <div className={`stats-progreso${study ? '' : ' ph'}`} aria-busy={!study || undefined}>
                  <StackBar label={t('estadisticas.tuProgreso')} parts={[{ cls: 'learned', value: s.learned }, { cls: 'learning', value: s.learning }]} />
                  <ul className="resumen-leyenda">
                    <li><span className="dot learned" />{t('estadisticas.aprendidas')}: <strong>{numero(s.learned)}</strong></li>
                    <li><span className="dot learning" />{t('estadisticas.aprendiendo')}: <strong>{numero(s.learning)}</strong></li>
                    <li>{t('estadisticas.sinVer')}: <strong>{numero(s.unseen)}</strong></li>
                    <li>{t('estadisticas.totalPosiciones')}: <strong>{numero(s.total)}</strong></li>
                  </ul>
                </div>
              );
            })()}
          </>}

          {st.repasos !== 'none' && <>
            <h3>{t('estadisticas.repasosTitulo')}</h3>
            <div className={study ? undefined : 'ph'} aria-busy={!study || undefined}>
              <dl className="stats-cards">
                <div><dt>{t('estadisticas.estaSemana')}</dt><dd>{numero(lastWeek?.reviews ?? 0)}</dd></div>
                <div><dt>{t('estadisticas.repasos12')}</dt><dd>{numero(weeksTotal)}</dd></div>
              </dl>
              {(!study || study.weeks.length > 0) && (
                <div className="week-bars" role="img" aria-label={t('estadisticas.repasosSemana')}>
                  {(study ?? EMPTY_STUDY).weeks.map((w) => (
                    <div key={w.week} className="week-bar" title={t('estadisticas.semana', { week: w.week, n: w.reviews, ok: w.good })}>
                      <div style={{ height: `${(100 * w.reviews) / maxWeek}%` }}><div style={{ height: `${w.reviews ? (100 * w.good) / w.reviews : 0}%` }} /></div>
                      <span>{w.week.slice(5).split('-').reverse().join('/')}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>}

          {st.dificiles !== 'none' && <>
            <h3>{t('estadisticas.loQueMasFallas')}</h3>
            {!study ? <Skeleton kind="dificiles" /> : study.hardest.length === 0 ? <p className="muted">{t('stats.sinFallos')}</p> : (
              <ol className="imp-list hard-list">
                {study.hardest.slice(0, 5).map((h, i) => (
                  <li key={h.repertoire_id + h.epd + h.to_epd} className="imp-card">
                    <p className="imp-frase"><span className="muted">{i + 1}.</span> {lineOf(h.repertoire_id, h.epd) && `${lineOf(h.repertoire_id, h.epd)} → `}<strong>{fmtSan(h.san)}</strong>{!rid && <><br /><span className="muted small">{repName(h.repertoire_id)}</span></>}</p>
                    <div className="imp-score"><FailBar failures={h.failures} attempts={h.attempts} /><span>{t('stats.fallosDeIntentos', { fallos: numero(h.failures), intentos: numero(h.attempts) })}</span></div>
                    <div className="imp-actions">
                      {onTrainAt && <button className="primary" onClick={() => onTrainAt(h.repertoire_id, h.epd)}>{t('importantes.entrenar')}</button>}
                      <button onClick={() => onOpenAt(h.repertoire_id, h.epd)}>{t('estadisticas.ver')}</button>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </>}
        </div>
      )}
      {picker}
    </section>
  );
}

/** Datos vacíos con la misma forma que los reales: dan al bloque en carga su alto exacto (12 semanas, como el servidor). */
const EMPTY_STUDY: StudySummary = {
  weeks: Array.from({ length: 12 }, (_, i) => ({ week: `2000-01-${String(i + 10).padStart(2, '0')}`, reviews: 0, good: 0 })),
  learned: 0, learning: 0, total: 0, unseen: 0, hardest: [],
};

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
