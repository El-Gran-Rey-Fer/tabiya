import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import i18n, { cambiarIdioma, IDIOMAS, type Idioma } from './i18n';
import { Login, signOut } from './components/Auth';
import { Icon, type IconName } from './components/Icon';
import { useThemePref, type ThemePref } from './lib/useTheme';
import { useSoundEnabled } from './lib/sound';
import { useAjusteArbol } from './lib/arbolAjustes';
import { NOTATIONS, sanIn, useNotation } from './lib/notation';
import type { Session } from '@supabase/supabase-js';
import { OfflineStatus } from './components/OfflineStatus';
import { FeedbackModal } from './components/FeedbackModal';
import { needsOnline, useOnline } from './lib/useOnline';
import { supabase } from './lib/supabase';
import { Explorer } from './components/Explorer';
import { Study } from './components/Study';
import { buildTree, lineText } from './lib/tree';
import { Library } from './components/Library';
import { Skeleton } from './components/Skeleton';
import { Today, type PracticeItem, type PracticeMode } from './components/Today';
import { Practice } from './components/Practice';
import { Cuentas } from './components/Cuentas';
import { Stats } from './components/Stats';
import { GetMore } from './components/GetMore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AddPgnModal, DeleteModal, PropertiesModal } from './components/RepertoireModals';
import { downloadPgn } from './lib/pgnExport';
import { importPgn, type Color, type Repertoire } from './lib/repertoire';
import { addMoves, deleteRepertoire, loadRepertoire, onStale, deleteFrom, promoteMove, reorderMoves, markMove, saveNote, saveBranchName, rememberRepertoire, listRepertoires, localRepertoire, onRefreshing, refreshingCount, downloadAll, CARDS_WAIT_MS } from './lib/store';
import { withAdded, withBranchName, withMark, withNote, withoutMoves, withPriorities } from './lib/edit';
import { isOfflineSession, useSession } from './lib/useSession';
import { goBack, goUp, HOME_PATH, navigate, pathFor, REPS_PATH, SETTINGS_TABS, useRoute, type SettingsTab } from './lib/route';
import { useAutoUpdate } from './lib/useAutoUpdate';
import { resumeGamesReview, startGamesReview, startPositionsBackfill, useGamesReviewProgress } from './lib/gamesStore';
import { RepasoProgreso } from './components/RepasoProgreso';
import { useStudySettings } from './lib/useStudySettings';
import { LimitControl } from './components/LimitControl';
import type { CountSource } from './lib/limitCount';
import { marksOf } from './lib/study';
import { rivalPositions } from './lib/explorer';
import { speedLabel } from './lib/games';
import { EnlaceLegal, PaginaLegalView } from './components/Legal';

interface Open {
  id: string;
  /** Abrir el árbol en esta posición (EPD), p. ej. donde se salió una partida */
  startAt?: string;
  /** Con startAt: jugada del rival puesta como provisional, para elegir respuesta */
  answer?: string;
  name: string;
  repertoire: Repertoire;
}

export default function App() {
  useNotation(); // al cambiar la notación se vuelve a pintar todo
  const { t } = useTranslation();
  const session = useSession();
  // Cada pantalla tiene su dirección: la pantalla se deduce de la URL (Atrás, Adelante, recargar y enlaces).
  const { route, path } = useRoute();
  const [open, setOpen] = useState<Open | null>(null);
  // Estudiando (práctica, o el estudio dentro de un repertorio): no se recarga la app por una versión nueva.
  const [studyingInside, setStudyingInside] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [local, setLocal] = useState(false);
  const view: View = route.name === 'home' ? 'home' : route.name === 'stats' ? 'stats' : route.name === 'settings' ? 'settings' : route.name === 'get-more' ? 'more' : 'reps';
  const [practice, setPractice] = useState<{ mode: PracticeMode; queue: PracticeItem[]; newQueue?: PracticeItem[] } | null>(null);
  const [feedback, setFeedback] = useState(false);
  const [stale, setStale] = useState<string | null>(null);
  useEffect(() => onStale((reason) => setStale(t('errores.copiaLocal', { error: reason }))), [t]);
  // Las partidas importadas antes de guardar sus posiciones se rellenan solas, una vez por sesión de la app.
  const online = useOnline();
  const routeStudy = route.name === 'rep' && route.mode === 'study';
  useAutoUpdate({ studying: !!practice || routeStudy || studyingInside });
  const uid = session?.user.id;
  // Con la sesión confirmada (no solo la copia): lo que necesita servidor.
  const confirmed = !!session && !isOfflineSession(session);
  useEffect(() => { if (uid && confirmed && supabase && online) void startPositionsBackfill(uid).catch(() => undefined).then(() => startGamesReview()); }, [uid, confirmed, online]);
  useEffect(() => { if (uid && confirmed && supabase && online) void downloadAll().catch(() => undefined); }, [uid, confirmed, online]);
  // El reprocesado de partidas se reanuda al volver a la pestaña (la conexión ya lo hace el efecto de arriba).
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible' && navigator.onLine !== false) void resumeGamesReview('visible'); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // Lo abierto, siempre al día (para aplicar cambios y descargas por detrás sin cerrar sobre datos viejos).
  const openRef = useRef<Open | null>(null);
  openRef.current = open;
  const studyingRef = useRef(false);
  studyingRef.current = !!practice || routeStudy || studyingInside;
  const practiceRef = useRef(practice);
  practiceRef.current = practice;
  /** Repertorio que se está descargando para abrirlo: si la URL cambia antes de acabar, se descarta. */
  const loadingRef = useRef<string | null>(null);
  const edits = useRef(0);
  const waiting = useRef<{ id: string; name: string; repertoire: Repertoire } | null>(null);
  const refreshing = useSyncExternalStore(onRefreshing, refreshingCount);

  const setFresh = (f: { id: string; name: string; repertoire: Repertoire }) => {
    const o = openRef.current;
    if (!o || o.id !== f.id) return;
    const next = { ...o, name: f.name, repertoire: f.repertoire };
    openRef.current = next;
    setOpen(next);
  };
  // Lo recién descargado no se mete en mitad de un estudio: espera a que acabe.
  useEffect(() => { if (!studyingRef.current && waiting.current) { const f = waiting.current; waiting.current = null; setFresh(f); } });

  // Un cambio ya guardado en el servidor: se aplica a la pantalla y a la copia del móvil, sin descargar todo.
  const patchOpen = (fn: (r: Repertoire) => Repertoire) => {
    const o = openRef.current;
    if (!o) return;
    edits.current++;
    const repertoire = fn(o.repertoire);
    const next = { ...o, repertoire };
    openRef.current = next;
    setOpen(next);
    rememberRepertoire(o.id, o.name, repertoire);
  };

  /**
   * `fresh`: descarga y espera (tras añadir un PGN o cambiar propiedades). Si no, con copia en el móvil
   * se abre al instante y se actualiza por detrás; estudiando se espera a lo último (hasta 2 s).
   */
  async function openRepertoire(id: string, mode?: 'study' | 'stats', startAt?: string, fresh = false, answer?: string) {
    setError(null);
    loadingRef.current = id;
    if (!fresh) navigate(pathFor({ name: 'rep', id, mode }));
    try {
      const started = edits.current;
      const { name, repertoire } = await loadRepertoire(id, fresh ? { waitMs: Infinity } : mode === 'study' ? { waitMs: CARDS_WAIT_MS } : {
        onFresh: (f) => { const full = { id, ...f }; if (studyingRef.current) waiting.current = full; else setFresh(full); },
        stillValid: () => edits.current === started,
      });
      if (loadingRef.current !== id) return; // se fue a otra pantalla mientras cargaba
      loadingRef.current = null;
      setOpen({ id, name, repertoire, startAt, answer });
    } catch (e) {
      if (loadingRef.current !== id) return;
      loadingRef.current = null;
      setError(e instanceof Error ? e.message : String(e));
      if (!openRef.current) navigate(REPS_PATH, true);
    }
  }

  // La URL manda: al cambiar de dirección (Atrás, Adelante, enlace o recarga) se ajusta lo que hay abierto.
  useEffect(() => {
    if (route.name === 'unknown') { navigate(HOME_PATH + location.search + location.hash, true); return; }
    if (!session) return; // sin sesión se ve el acceso en esta misma dirección; al entrar se sigue en ella
    if (route.name !== 'rep') { loadingRef.current = null; setOpen((o) => (o ? null : o)); }
    if (route.name !== 'practice') setPractice((p) => (p ? null : p));
    else if (!practiceRef.current) navigate(HOME_PATH, true); // la cola de repaso no se puede reconstruir al recargar
    if (route.name === 'rep' && openRef.current?.id !== route.id && loadingRef.current !== route.id) void openRepertoire(route.id, route.mode);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, !!session]);

  const startPractice = (mode: PracticeMode, queue: PracticeItem[], newQueue?: PracticeItem[]) => {
    setPractice({ mode, queue, newQueue });
    navigate(pathFor({ name: 'practice', mode }));
  };

  // Las páginas legales se ven sin sesión: van antes de la pantalla de entrada.
  if (route.name === 'privacy' || route.name === 'legal') return <PaginaLegalView pagina={route.name} />;
  if (session === null && supabase && !local) return <Login />;
  if (session === undefined) return <div className="app"><header><Brand /></header><Skeleton kind="cards" /></div>;
  if (!session)
    return (
      <div className="app">
        <header>
          <Brand />
          {supabase && <button onClick={() => setLocal(false)}>{t('comun.entrar')}</button>}
          {!supabase && <span className="muted">{t('local.sinServidor')}</span>}
        </header>
        <LocalMode />
      </div>
    );

  const go = (v: View) => navigate(SECTION_PATH[v]); // lo abierto se cierra solo al cambiar la dirección
  const active = view;
  const screen = route.name === 'practice' ? `practica:${route.mode}` : route.name === 'rep' ? `repertorio:${route.mode ?? 'arbol'}` : view;
  const showPractice = route.name === 'practice' && !!practice;
  const showOpen = route.name === 'rep' && open?.id === route.id;
  return (
    <div className="shell">
      <aside className="sidebar">
        <Brand />
        <nav className="side-nav" aria-label={t('nav.principal')}>
          {SECTIONS.map((s) => (
            <button key={s.view} className={active === s.view ? 'active' : ''} aria-current={active === s.view ? 'page' : undefined} onClick={() => go(s.view)}>
              <Icon name={s.icon} size={20} />{t(s.label)}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <OfflineStatus />
          {supabase && <button className="with-ico feedback-btn" onClick={() => setFeedback(true)}><Icon name="message" />{t('comentarios.boton')}</button>}
          <ThemePicker />
          <div className="account">
            <span title={session.user.email}>{session.user.email}</span>
            {supabase && <button className="icon" title={t('comun.cerrarSesion')} aria-label={t('comun.cerrarSesion')} onClick={signOut}><Icon name="logout" /></button>}
          </div>
          <span className="side-version" title={t('ajustes.version', { version: __APP_VERSION__ })}>{__APP_VERSION__}</span>
        </div>
      </aside>
      <div className="content">
        <div className="topbar">
          <Brand />
          <span style={{ flex: 1 }} />
          <OfflineStatus />
          {supabase && <button className="icon" title={t('comentarios.boton')} aria-label={t('comentarios.boton')} onClick={() => setFeedback(true)}><Icon name="message" /></button>}
        </div>
        <div className="app">
          {refreshing > 0 && <div className="refreshing-bar" role="status" aria-label={t('comun.actualizando')} title={t('comun.actualizando')} />}
          {error && <p className="error">{error}</p>}
          {stale && <p className="error stale">{stale} <button className="link" onClick={() => setStale(null)}>{t('comun.cerrar')}</button></p>}
          <ErrorBoundary key={route.name + (route.name === 'rep' ? route.id : '') + (route.name === 'practice' ? route.mode : '')} message={t('errores.pantalla')} action={t('errores.volverInicio')} onReset={() => go('home')}>
          {showPractice && practice && (
            <Practice key={practice.mode + practice.queue.map((q) => q.id + (q.ask?.join() ?? '')).join()} mode={practice.mode} queue={practice.queue}
              onExit={() => goBack(HOME_PATH)}
              onMore={(queue) => setPractice({ mode: 'due', queue, newQueue: practice.newQueue })}
              onLearnNew={practice.newQueue?.length ? () => { setPractice({ mode: 'new', queue: practice.newQueue! }); navigate(pathFor({ name: 'practice', mode: 'new' }), true); } : undefined} />
          )}
          {route.name === 'home' && <Today uid={session.user.id} onOpen={openRepertoire} onTrain={(id, epd) => { void openRepertoire(id, 'study', epd); }} onPractice={startPractice} onGetMore={() => go('more')}
            onConnect={() => navigate(pathFor({ name: 'settings', tab: 'partidas' }))} onStats={() => go('stats')} onReps={() => go('reps')} />}
          {route.name === 'reps' && <Library onHome={() => go('home')} onOpen={openRepertoire} onPractice={startPractice} />}
          {route.name === 'stats' && <Stats onTrainAt={(id, epd) => { void openRepertoire(id, 'study', epd); }}
            onOpenRep={(id) => { void openRepertoire(id, 'stats'); }}
            onAnswerAt={(id, epd, san) => { void openRepertoire(id, undefined, epd, false, san); }}
            onGoReps={() => go('reps')} onGoSettings={() => navigate(pathFor({ name: 'settings', tab: 'partidas' }))} />}
          {route.name === 'get-more' && <GetMore />}
          {route.name === 'settings' && <Settings session={session} tab={route.tab ?? 'general'} onFeedback={() => setFeedback(true)} />}
          {route.name === 'rep' && !showOpen && <Skeleton kind="cards" />}
          {showOpen && open && (
            <OpenRepertoire
              key={open.id + (open.startAt ?? '')}
              open={open}
              routeMode={route.name === 'rep' ? route.mode : undefined}
              onBack={() => goUp(REPS_PATH)}
              onStudying={setStudyingInside}
              onReload={() => openRepertoire(open.id, undefined, undefined, true)}
              onPatch={patchOpen}
              onOpenOther={(id, at) => { void openRepertoire(id, undefined, at); }}
            />
          )}
          </ErrorBoundary>
        </div>
      </div>
      <nav className="bottom-nav" aria-label={t('nav.principal')}>
        {SECTIONS.map((s) => (
          <button key={s.view} className={active === s.view ? 'active' : ''} aria-current={active === s.view ? 'page' : undefined} onClick={() => go(s.view)}>
            <Icon name={s.icon} size={24} />{t(s.label)}
          </button>
        ))}
      </nav>
      {feedback && <FeedbackModal screen={screen} onClose={() => setFeedback(false)} />}
    </div>
  );
}

type View = 'home' | 'reps' | 'stats' | 'more' | 'settings';
const SECTION_PATH: Record<View, string> = { home: HOME_PATH, reps: REPS_PATH, stats: pathFor({ name: 'stats' }), more: pathFor({ name: 'get-more' }), settings: pathFor({ name: 'settings' }) };
const SECTIONS: { view: View; label: 'nav.inicio' | 'nav.repertorios' | 'nav.estadisticas' | 'nav.conseguir' | 'nav.ajustes'; icon: IconName }[] = [
  { view: 'home', label: 'nav.inicio', icon: 'home' },
  { view: 'reps', label: 'nav.repertorios', icon: 'book' },
  { view: 'stats', label: 'nav.estadisticas', icon: 'chart' },
  { view: 'more', label: 'nav.conseguir', icon: 'download' },
  { view: 'settings', label: 'nav.ajustes', icon: 'gear' },
];

const THEMES: { value: ThemePref; label: 'tema.claro' | 'tema.oscuro' | 'tema.auto' }[] = [
  { value: 'light', label: 'tema.claro' },
  { value: 'dark', label: 'tema.oscuro' },
  { value: 'auto', label: 'tema.auto' },
];

/** Logo y nombre: llevan al Inicio. Enlace de verdad: se puede abrir en otra pestaña. */
function Brand() {
  return (
    <a className="brand" href={HOME_PATH} onClick={(e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      navigate(HOME_PATH);
    }}><img src="/logo.png" alt="" /><span>Tabiya</span></a>
  );
}

/** Claro, oscuro o el del sistema. */
function ThemePicker() {
  const { t } = useTranslation();
  const [pref, setPref] = useThemePref();
  return (
    <div className="theme">
      <span className="theme-label" id="tema">{t('tema.titulo')}</span>
      <div className="theme-pick" role="radiogroup" aria-labelledby="tema">
        {THEMES.map((m) => (
          <button key={m.value} role="radio" aria-checked={pref === m.value} onClick={() => setPref(m.value)}>{t(m.label)}</button>
        ))}
      </div>
    </div>
  );
}

/** Sonido de las jugadas, aciertos y fallos: activado o silenciado. */
function SoundPicker() {
  const { t } = useTranslation();
  const [on, setOn] = useSoundEnabled();
  return (
    <section>
      <span className="theme-label" id="sonido">{t('ajustes.sonido')}</span>
      <div className="theme-pick sound-pick" role="radiogroup" aria-labelledby="sonido">
        <button role="radio" aria-checked={on} onClick={() => setOn(true)}>{t('ajustes.conSonido')}</button>
        <button role="radio" aria-checked={!on} onClick={() => setOn(false)}>{t('ajustes.sinSonido')}</button>
      </div>
      <p className="muted" style={{ margin: 0 }}>{t('ajustes.sonidoNota')}</p>
    </section>
  );
}

/** Cómo se escriben las piezas en toda la app. La SAN guardada y los PGN siguen en inglés. */
function NotationPicker() {
  const { t } = useTranslation();
  const [notation, setNotation] = useNotation();
  return (
    <section>
      <span className="theme-label" id="notacion">{t('ajustes.notacion')}</span>
      <div className="theme-pick" role="radiogroup" aria-labelledby="notacion">
        {NOTATIONS.map((n) => (
          <button key={n} role="radio" aria-checked={notation === n} onClick={() => setNotation(n)}>
            {t(`ajustes.notacion_${n}`)} <span className="muted">{sanIn('Nf3', n)}</span>
          </button>
        ))}
      </div>
      <p className="muted" style={{ margin: 0 }}>{t('ajustes.notacionNota')}</p>
    </section>
  );
}

/** Todos los repertorios, de la copia del dispositivo, para contar cuántas jugadas entran. */
function useAllCountSources() {
  const [all, setAll] = useState<{ sources: CountSource[] | null; partial: boolean }>({ sources: null, partial: false });
  useEffect(() => {
    let live = true;
    listRepertoires()
      .then(async (list) => {
        const loaded = await Promise.allSettled(list.map((r) => localRepertoire(r.id)));
        const sources = loaded.flatMap((r) => {
          if (r.status !== 'fulfilled') return [];
          const tree = buildTree(r.value.repertoire);
          return [{ tree, marks: marksOf(tree), rival: rivalPositions(r.value.repertoire) }];
        });
        if (live) setAll({ sources, partial: sources.length < list.length });
      })
      .catch(() => { if (live) setAll({ sources: [], partial: false }); }); // sin lista no hay cifras
    return () => { live = false; };
  }, []);
  return all;
}

/** Hasta dónde se estudia cada línea: el mismo valor que se cambia al estudiar. */
function LimitSetting() {
  const { t } = useTranslation();
  const [study, update] = useStudySettings();
  const all = useAllCountSources();
  return (
    <section>
      <span className="theme-label">{t('limite.titulo')}</span>
      <LimitControl value={study} sources={all.sources} partial={all.partial} onChange={({ limit, maxDepth, minSharePct }) => update({ limit, maxDepth, minSharePct })} />
      <p className="muted" style={{ margin: 0 }}>{t('ajustes.estudiasNota')}</p>
    </section>
  );
}

/** Tras responder al estudiar, una línea con las veces que has llegado a la jugada y tu % de aciertos. Encendido por defecto. */
function AnswerCountToggle() {
  const { t } = useTranslation();
  const [study, update] = useStudySettings();
  return (
    <section>
      <label>
        <input type="checkbox" checked={study.showAnswerCount}
          onChange={(e) => update({ showAnswerCount: e.target.checked })} />
        {' '}{t('ajustes.verVeces')}
      </label>
    </section>
  );
}

/** Las partidas reales cuentan como repaso de las jugadas de tu libro. Apagado por defecto. */
function GamesReviewToggle() {
  const { t } = useTranslation();
  const [study, update] = useStudySettings();
  const review = useGamesReviewProgress();
  return (
    <section>
      <label>
        <input type="checkbox" checked={study.gamesCountAsReview}
          onChange={(e) => { update({ gamesCountAsReview: e.target.checked }); if (e.target.checked) void startGamesReview(); }} />
        {' '}{t('ajustes.partidasRepaso')}
      </label>
      {study.gamesCountAsReview && (
        <fieldset>
          <legend>{t('ajustes.ritmosCuentan')}</legend>
          {(['bullet', 'blitz', 'rapid', 'classical', 'correspondence'] as const).map((sp) => (
            <label key={sp}>
              <input type="checkbox" checked={study.countedSpeeds.includes(sp)}
                onChange={(e) => update({ countedSpeeds: e.target.checked ? [...study.countedSpeeds, sp] : study.countedSpeeds.filter((x) => x !== sp) })} />
              {' '}{speedLabel(sp)}
            </label>
          ))}
        </fieldset>
      )}
      {study.gamesCountAsReview && <RepasoProgreso review={review} />}
      {study.gamesCountAsReview && !!review.pending && review.error && <p className="muted" style={{ margin: 0 }}>{t('ajustes.repasoError')}</p>}
    </section>
  );
}

/** Casillas del árbol del repertorio (antes junto al árbol). Se guardan con la cuenta. */
function ArbolToggles() {
  const { t } = useTranslation();
  const [porcentajes, setPorcentajes] = useAjusteArbol('tabiya-porcentajes', true);
  const [nombres, setNombres] = useAjusteArbol('tabiya-nombres-rama', true);
  const [aciertos, setAciertos] = useAjusteArbol('tabiya-arbol-aciertos', false);
  return (
    <section>
      <h3>{t('ajustes.arbol')}</h3>
      <label>
        <input type="checkbox" checked={porcentajes} onChange={(e) => setPorcentajes(e.target.checked)} />
        {' '}{t('lichess.porcentajes')}
      </label>
      <p className="muted" style={{ margin: 0 }}>{t('lichess.porcentajesTitulo')}</p>
      <label>
        <input type="checkbox" checked={nombres} onChange={(e) => setNombres(e.target.checked)} />
        {' '}{t('rama.mostrar')}
      </label>
      <p className="muted" style={{ margin: 0 }}>{t('rama.mostrarTitulo')}</p>
      <label>
        <input type="checkbox" checked={aciertos} onChange={(e) => setAciertos(e.target.checked)} />
        {' '}{t('arbol.aciertos')}
      </label>
      <p className="muted" style={{ margin: 0 }}>{t('arbol.aciertosTitulo')}</p>
      <div className="tree-hits-legend muted small">
        <div className="tree-hits-scale" />
        <div className="tree-hits-ends"><span>0 %</span><span>50 %</span><span>100 %</span></div>
      </div>
    </section>
  );
}

/** Ajustes en cuatro subpestañas, cada una con su dirección (/settings/estudio...): recargar y Atrás las conservan. */
function Settings({ session, tab, onFeedback }: { session: Session; tab: SettingsTab; onFeedback: () => void }) {
  const { t } = useTranslation();
  // Cambiar de subpestaña sustituye la entrada del historial: Atrás sale de Ajustes, no recorre cada pestaña.
  const pick = (next: SettingsTab) => {
    navigate(pathFor({ name: 'settings', tab: next }), true);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };
  return (
    <div className="settings">
      <h2>{t('ajustes.titulo')}</h2>
      <div className="settings-tabs" role="group" aria-label={t('ajustes.pestanas')}>
        {SETTINGS_TABS.map((k) => (
          <button key={k} type="button" aria-pressed={k === tab} onClick={() => pick(k)}>{t(`ajustes.pestana.${k}`)}</button>
        ))}
      </div>
      {tab === 'general' && (
        <>
          <section>
            <ThemePicker />
            <p className="muted" style={{ margin: 0 }}>{t('tema.autoNota')}</p>
          </section>
          <SoundPicker />
          <NotationPicker />
          {Object.keys(IDIOMAS).length > 1 && (
            <section>
              <h3>{t('ajustes.idioma')}</h3>
              <select value={i18n.language} onChange={(e) => cambiarIdioma(e.target.value as Idioma)}>
                {(Object.keys(IDIOMAS) as Idioma[]).map((k) => <option key={k} value={k}>{IDIOMAS[k].nombre}</option>)}
              </select>
            </section>
          )}
        </>
      )}
      {tab === 'estudio' && (
        <>
          <LimitSetting />
          <AnswerCountToggle />
          <ArbolToggles />
        </>
      )}
      {tab === 'partidas' && (
        <>
          <GamesReviewToggle />
          <section>
            <h3>{t('partidas.titulo')}</h3>
            <Cuentas />
          </section>
        </>
      )}
      {tab === 'cuenta' && (
        <>
          {supabase && (
            <section>
              <h3>{t('comentarios.titulo')}</h3>
              <p className="muted" style={{ margin: 0 }}>{t('comentarios.ajustesNota')}</p>
              <button className="with-ico" style={{ justifySelf: 'start' }} onClick={onFeedback}><Icon name="message" />{t('comentarios.boton')}</button>
            </section>
          )}
          <section>
            <h3>{t('legal.enlacePrivacidad')}</h3>
            <p className="legal-enlaces"><EnlaceLegal pagina="privacy" /> · <EnlaceLegal pagina="legal" /></p>
          </section>
          <section>
            <h3>{t('ajustes.cuenta')}</h3>
            <span>{session.user.email}</span>
            <span className="muted small">{t('ajustes.version', { version: __APP_VERSION__ })}</span>
            {supabase && <button className="with-ico" style={{ justifySelf: 'start' }} onClick={signOut}><Icon name="logout" />{t('comun.cerrarSesion')}</button>}
          </section>
        </>
      )}
    </div>
  );
}

function OpenRepertoire({ open, routeMode, onBack, onReload, onPatch, onStudying, onOpenOther }: {
  open: Open; routeMode?: 'study' | 'stats'; onBack: () => void; onReload: () => Promise<void>; onPatch: (fn: (r: Repertoire) => Repertoire) => void; onStudying: (studying: boolean) => void;
  onOpenOther: (repertoireId: string, epd: string) => void;
}) {
  const { t } = useTranslation();
  const [modal, setModal] = useState<'props' | 'add' | 'delete' | null>(null);
  // Qué se estudia (sin branch, todo el repertorio). Que se esté estudiando o viendo estadísticas lo dice la URL (routeMode).
  // Estudiar desde una posición (p. ej. "Entrenar esta posición" en una partida): la rama que empieza ahí.
  const [studyOpts, setStudyOpts] = useState<{ branch?: string; onlyImportant?: boolean }>(() => {
    const branch = open.startAt ? buildTree(open.repertoire).canonical.get(open.startAt) : undefined;
    return branch ? { branch } : {};
  });
  const studying = routeMode === 'study' ? studyOpts : false;
  const stats = routeMode === 'stats';
  const treePath = pathFor({ name: 'rep', id: open.id });
  const fromStats = (history.state as { prev?: string } | null)?.prev === pathFor({ name: 'stats' });
  const setStudying = (o: { branch?: string; onlyImportant?: boolean }) => { setStudyOpts(o); navigate(pathFor({ name: 'rep', id: open.id, mode: 'study' })); };
  // Se avisa a quien está arriba de si se está estudiando: con una versión nueva, no se recarga en pleno estudio.
  const isStudying = !!studying;
  useEffect(() => { onStudying(isStudying); return () => onStudying(false); }, [isStudying, onStudying]);
  const hasImportant = useMemo(() => [...open.repertoire.moves.values()].some((l) => l.some((m) => m.important)), [open.repertoire]);
  // Dónde se abre el árbol (y, si se viene a elegir respuesta, con qué jugada del rival puesta).
  const [target, setTarget] = useState({ startAt: open.startAt, answer: open.answer });
  const { startAt } = target;
  // Al salir del árbol, la jugada provisional ya no vuelve a ponerse.
  useEffect(() => { if (routeMode) setTarget((x) => (x.answer ? { ...x, answer: undefined } : x)); }, [routeMode]);
  const [branchTarget, setBranchTarget] = useState<string | null>(null);
  const online = useOnline();
  const cards = [...open.repertoire.moves.values()].some((l) => l.some((m) => m.ours));

  if (studying)
    return (
      <Study key={(studying.branch ?? '') + (studying.onlyImportant ? '*' : '')} repertoireId={open.id} rep={open.repertoire} branch={studying.branch} onlyImportant={studying.onlyImportant}
        title={studying.branch ? t('repertorio.entrenarRama') : studying.onlyImportant ? t('repertorio.estudiarImportante') : t('repertorio.estudiar')}
        subtitle={studying.branch ? `${open.name}: ${lineText(buildTree(open.repertoire), studying.branch)}` : open.name}
        // Quien llegó desde el Inicio (practicar un error) vuelve a él.
        onExit={() => ((history.state as { prev?: string } | null)?.prev === HOME_PATH ? history.back() : goUp(treePath))} onShowTree={() => goUp(treePath)}
        onSaveNote={async (epd, note) => { await saveNote(open.id, epd, note); onPatch((r) => withNote(r, epd, note)); }} />
    );

  if (stats)
    return (
      <>
        <div className="rep-header">
          {/* Quien llegó desde Estadísticas vuelve a ellas (y el botón ya dice dónde está). */}
          {fromStats
            ? <button className="with-ico" onClick={() => history.back()}><Icon name="back" />{t('estadisticas.titulo')}</button>
            : <button className="with-ico" onClick={onBack}><Icon name="back" />{t('repertorio.misRepertorios')}</button>}
          <button className="with-ico" onClick={() => goUp(treePath)} title={t('repertorio.volverArbol', { name: open.name })}><Icon name="tree" />{t('repertorio.verArbol')}</button>
          {!fromStats && <h2>{t('repertorio.estadisticas')}</h2>}
        </div>
        <Stats repertoire={{ id: open.id, rep: open.repertoire }}
          onTrainAt={(_id, epd) => { const branch = buildTree(open.repertoire).canonical.get(epd); setStudying(branch ? { branch } : {}); }}
          onAnswerAt={(_id, epd, san) => { setTarget({ startAt: epd, answer: san }); navigate(treePath); }} />
      </>
    );

  return (
    <>
      <div className="rep-header">
        <button className="with-ico" onClick={onBack}><Icon name="back" />{t('repertorio.misRepertorios')}</button>
        <h2>{open.name}</h2>
        <button className="with-ico" onClick={() => navigate(pathFor({ name: 'rep', id: open.id, mode: 'stats' }))}><Icon name="chart" />{t('repertorio.estadisticas')}</button>
        {hasImportant && <button className="with-ico" disabled={!cards} title={t('repertorio.estudiarImportanteTitulo')} onClick={() => setStudying({ onlyImportant: true })}><Icon name="star" />{t('repertorio.importante')}</button>}
        {branchTarget && <button className="train-branch with-ico" disabled={!cards} onClick={() => setStudying({ branch: branchTarget })}><Icon name="play" />{t('explorador.entrenarRama')}</button>}
        <button className="primary with-ico" disabled={!cards} onClick={() => setStudying({})}><Icon name="play" />{t('repertorio.estudiar')}</button>
        <button disabled={!online} title={online ? t('repertorio.propiedades') : needsOnline()} onClick={() => setModal('props')} className="icon" aria-label={t('repertorio.propiedades')}><Icon name="gear" /></button>
        <button disabled={!online} title={online ? t('repertorio.anadirPgn') : needsOnline()} onClick={() => setModal('add')} className="icon" aria-label={t('repertorio.anadirPgn')}><Icon name="upload" /></button>
        <button onClick={() => downloadPgn(open.repertoire, open.name)} disabled={open.repertoire.moves.size === 0} className="icon" title={t('repertorio.exportarPgn')} aria-label={t('repertorio.exportarPgn')}><Icon name="download" /></button>
        <button className="danger icon" disabled={!online} title={online ? t('repertorio.borrar') : needsOnline()} onClick={() => setModal('delete')} aria-label={t('repertorio.borrar')}><Icon name="trash" /></button>
      </div>
      <Explorer key={startAt ?? ''} answer={target.answer} onBranchTarget={setBranchTarget} rep={open.repertoire} repertoireId={open.id} startAt={startAt} onOpenOther={onOpenOther} canEdit={online} onTrainBranch={(branch) => setStudying({ branch })} onSave={async (moves) => { const saved = await addMoves(open.id, moves, open.repertoire); onPatch((r) => withAdded(r, saved)); }}
        onDelete={async (move) => { const gone = await deleteFrom(open.id, open.repertoire, move); onPatch((r) => withoutMoves(r, gone)); return gone; }}
        onRestore={async (moves) => { const saved = await addMoves(open.id, moves); onPatch((r) => withAdded(r, saved)); }}
        onPromote={async (move) => { const moved = await promoteMove(open.id, open.repertoire, move); onPatch((r) => withPriorities(r, [moved])); }}
        onReorder={async (moves) => { await reorderMoves(open.id, moves); onPatch((r) => withPriorities(r, moves)); }}
        onMark={async (move, mark) => { await markMove(open.id, move, mark); onPatch((r) => withMark(r, move, mark)); }}
        onSaveNote={async (epd, note) => { await saveNote(open.id, epd, note); onPatch((r) => withNote(r, epd, note)); }}
        onSaveBranchName={async (epd, name) => { await saveBranchName(open.id, epd, name); onPatch((r) => withBranchName(r, epd, name)); }} />
      {modal === 'props' && (
        <PropertiesModal id={open.id} name={open.name} color={open.repertoire.color}
          onClose={() => setModal(null)} onSaved={() => { setModal(null); onReload(); }} />
      )}
      {modal === 'add' && (
        <AddPgnModal id={open.id} name={open.name} rep={open.repertoire} onClose={() => setModal(null)} onAdded={() => { setModal(null); onReload(); }} />
      )}
      {modal === 'delete' && (
        <DeleteModal name={open.name} onClose={() => setModal(null)} onConfirm={async () => { await deleteRepertoire(open.id); onBack(); }} />
      )}
    </>
  );
}

/** Sin sesión: se puede probar con un PGN, pero no se guarda nada. */
function LocalMode() {
  const { t } = useTranslation();
  const [color, setColor] = useState<Color>('white');
  const [rep, setRep] = useState<Repertoire | null>(null);
  return (
    <>
      <p className="muted">{t('local.nota')}</p>
      <section className="import">
        <select value={color} onChange={(e) => setColor(e.target.value as Color)}>
          <option value="white">{t('local.juegoBlancas')}</option>
          <option value="black">{t('local.juegoNegras')}</option>
        </select>
        <input type="file" accept=".pgn,text/plain" onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) setRep(importPgn(await f.text(), color).repertoire ?? null);
        }} />
      </section>
      {rep && <Explorer key={rep.root + rep.moves.size} rep={rep} />}
    </>
  );
}
