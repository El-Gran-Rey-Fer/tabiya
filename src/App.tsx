import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import i18n, { cambiarIdioma, IDIOMAS, type Idioma } from './i18n';
import { Login, signOut } from './components/Auth';
import { Icon, type IconName } from './components/Icon';
import { useThemePref, type ThemePref } from './lib/useTheme';
import { useSoundEnabled } from './lib/sound';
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
import type { PracticeItem, PracticeMode } from './components/Today';
import { Practice } from './components/Practice';
import { Cuentas } from './components/Cuentas';
import { Stats } from './components/Stats';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AddPgnModal, DeleteModal, PropertiesModal } from './components/RepertoireModals';
import { downloadPgn } from './lib/pgnExport';
import { importPgn, type Color, type Repertoire } from './lib/repertoire';
import { addMoves, deleteRepertoire, loadRepertoire, onStale, deleteFrom, promoteMove, reorderMoves, markMove, saveNote, saveBranchName, rememberRepertoire, onRefreshing, refreshingCount, CARDS_WAIT_MS } from './lib/store';
import { withAdded, withBranchName, withMark, withNote, withoutMoves, withPriorities } from './lib/edit';
import { useSession } from './lib/useSession';
import { useAutoUpdate } from './lib/useAutoUpdate';
import { resumeGamesReview, startGamesReview, startPositionsBackfill, useGamesReviewProgress } from './lib/gamesStore';
import { RepasoProgreso } from './components/RepasoProgreso';
import { useStudySettings } from './lib/useStudySettings';
import { speedLabel } from './lib/games';

interface Open {
  id: string;
  /** Abrir directamente en modo estudio o en estadísticas */
  mode?: 'study' | 'stats';
  /** Abrir el árbol en esta posición (EPD), p. ej. donde se salió una partida */
  startAt?: string;
  name: string;
  repertoire: Repertoire;
}

export default function App() {
  useNotation(); // al cambiar la notación se vuelve a pintar todo
  const { t } = useTranslation();
  const session = useSession();
  const [open, setOpen] = useState<Open | null>(null);
  // Estudiando (práctica, o el estudio dentro de un repertorio): no se recarga la app por una versión nueva.
  const [studyingInside, setStudyingInside] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [local, setLocal] = useState(false);
  const [view, setView] = useState<View>('reps'); // se abre en Mis repertorios: Inicio solo carga si se entra en él
  const [practice, setPractice] = useState<{ mode: PracticeMode; queue: PracticeItem[]; newQueue?: PracticeItem[] } | null>(null);
  const [feedback, setFeedback] = useState(false);
  const [stale, setStale] = useState<string | null>(null);
  useEffect(() => onStale((reason) => setStale(t('errores.copiaLocal', { error: reason }))), [t]);
  // Las partidas importadas antes de guardar sus posiciones se rellenan solas, una vez por sesión de la app.
  const online = useOnline();
  useAutoUpdate({ studying: !!practice || open?.mode === 'study' || studyingInside });
  const uid = session?.user.id;
  useEffect(() => { if (uid && supabase && online) void startPositionsBackfill(uid).catch(() => undefined).then(() => startGamesReview()); }, [uid, online]);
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
  studyingRef.current = !!practice || open?.mode === 'study' || studyingInside;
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
  async function openRepertoire(id: string, mode?: 'study' | 'stats', startAt?: string, fresh = false) {
    setError(null);
    try {
      const started = edits.current;
      const { name, repertoire } = await loadRepertoire(id, fresh ? {} : mode === 'study' ? { waitMs: CARDS_WAIT_MS } : {
        onFresh: (f) => { const full = { id, ...f }; if (studyingRef.current) waiting.current = full; else setFresh(full); },
        stillValid: () => edits.current === started,
      });
      setOpen({ id, name, repertoire, mode, startAt });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  if (session === null && supabase && !local) return <Login onTryLocal={() => setLocal(true)} />;
  if (!session)
    return (
      <div className="app">
        <header>
          <div className="brand"><img src="/logo.png" alt="" /><span>Tabiya</span></div>
          {supabase && <button onClick={() => setLocal(false)}>{t('comun.entrar')}</button>}
          {!supabase && <span className="muted">{t('local.sinServidor')}</span>}
        </header>
        <LocalMode />
      </div>
    );

  const go = (v: View) => { setOpen(null); setPractice(null); setView(v); };
  const active = practice ? 'reps' : open ? 'reps' : view;
  const screen = practice ? `practica:${practice.mode}` : open ? `repertorio:${open.mode ?? 'arbol'}` : view;
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><img src="/logo.png" alt="" /><span>Tabiya</span></div>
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
          <div className="brand"><img src="/logo.png" alt="" /><span>Tabiya</span></div>
          <span style={{ flex: 1 }} />
          <OfflineStatus />
          {supabase && <button className="icon" title={t('comentarios.boton')} aria-label={t('comentarios.boton')} onClick={() => setFeedback(true)}><Icon name="message" /></button>}
        </div>
        <div className="app">
          {refreshing > 0 && <div className="refreshing-bar" role="status" aria-label={t('comun.actualizando')} title={t('comun.actualizando')} />}
          {error && <p className="error">{error}</p>}
          {stale && <p className="error stale">{stale} <button className="link" onClick={() => setStale(null)}>{t('comun.cerrar')}</button></p>}
          <ErrorBoundary key={view + (open?.id ?? '') + (practice ? practice.mode : '')} message={t('errores.pantalla')} action={t('errores.volverInicio')} onReset={() => go('reps')}>
          {practice && (
            <Practice key={practice.mode + practice.queue.map((q) => q.id).join()} mode={practice.mode} queue={practice.queue}
              onExit={() => go('reps')}
              onLearnNew={practice.newQueue?.length ? () => setPractice({ mode: 'new', queue: practice.newQueue! }) : undefined} />
          )}
          {!practice && !open && view === 'reps' && <Library onOpen={openRepertoire} onPractice={(mode, queue, newQueue) => setPractice({ mode, queue, newQueue })} />}
          {!practice && !open && view === 'stats' && <Stats onTrainAt={(id, epd) => { setView('reps'); openRepertoire(id, 'study', epd); }}
            onPractice={(mode, queue, newQueue) => setPractice({ mode, queue, newQueue })}
            onGoReps={() => go('reps')} onGoSettings={() => go('settings')} />}
          {!practice && !open && view === 'settings' && <Settings session={session} onFeedback={() => setFeedback(true)} />}
          {!practice && open && (
            <OpenRepertoire
              key={open.id + (open.startAt ?? '')}
              open={open}
              onBack={() => setOpen(null)}
              onStudying={setStudyingInside}
              onReload={() => openRepertoire(open.id, undefined, undefined, true)}
              onPatch={patchOpen}
              onOpenOther={(id, at) => openRepertoire(id, undefined, at)}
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

type View = 'reps' | 'stats' | 'settings';
const SECTIONS: { view: View; label: 'nav.repertorios' | 'nav.estadisticas' | 'nav.ajustes'; icon: IconName }[] = [
  { view: 'reps', label: 'nav.repertorios', icon: 'book' },
  { view: 'stats', label: 'nav.estadisticas', icon: 'chart' },
  { view: 'settings', label: 'nav.ajustes', icon: 'gear' },
];

const THEMES: { value: ThemePref; label: 'tema.claro' | 'tema.oscuro' | 'tema.auto' }[] = [
  { value: 'light', label: 'tema.claro' },
  { value: 'dark', label: 'tema.oscuro' },
  { value: 'auto', label: 'tema.auto' },
];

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
      <p className="muted" style={{ margin: 0 }}>{t('ajustes.partidasRepasoNota')}</p>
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
          <p className="muted" style={{ margin: 0 }}>{t('ajustes.ritmosCuentanNota')}</p>
        </fieldset>
      )}
      {study.gamesCountAsReview && <RepasoProgreso review={review} />}
      {study.gamesCountAsReview && !!review.pending && review.error && <p className="muted" style={{ margin: 0 }}>{t('ajustes.repasoError')}</p>}
    </section>
  );
}

function Settings({ session, onFeedback }: { session: Session; onFeedback: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="settings">
      <h2>{t('ajustes.titulo')}</h2>
      <section>
        <ThemePicker />
        <p className="muted" style={{ margin: 0 }}>{t('tema.autoNota')}</p>
      </section>
      <SoundPicker />
      <NotationPicker />
      <GamesReviewToggle />
      <section>
        <h3>{t('partidas.titulo')}</h3>
        <Cuentas />
      </section>
      {Object.keys(IDIOMAS).length > 1 && (
        <section>
          <h3>{t('ajustes.idioma')}</h3>
          <select value={i18n.language} onChange={(e) => cambiarIdioma(e.target.value as Idioma)}>
            {(Object.keys(IDIOMAS) as Idioma[]).map((k) => <option key={k} value={k}>{IDIOMAS[k].nombre}</option>)}
          </select>
        </section>
      )}
      {supabase && (
        <section>
          <h3>{t('comentarios.titulo')}</h3>
          <p className="muted" style={{ margin: 0 }}>{t('comentarios.ajustesNota')}</p>
          <button className="with-ico" style={{ justifySelf: 'start' }} onClick={onFeedback}><Icon name="message" />{t('comentarios.boton')}</button>
        </section>
      )}
      <section>
        <h3>{t('ajustes.cuenta')}</h3>
        <span>{session.user.email}</span>
        <span className="muted small">{t('ajustes.version', { version: __APP_VERSION__ })}</span>
        {supabase && <button className="with-ico" style={{ justifySelf: 'start' }} onClick={signOut}><Icon name="logout" />{t('comun.cerrarSesion')}</button>}
      </section>
    </div>
  );
}

function OpenRepertoire({ open, onBack, onReload, onPatch, onStudying, onOpenOther }: {
  open: Open; onBack: () => void; onReload: () => Promise<void>; onPatch: (fn: (r: Repertoire) => Repertoire) => void; onStudying: (studying: boolean) => void;
  onOpenOther: (repertoireId: string, epd: string) => void;
}) {
  const { t } = useTranslation();
  const [modal, setModal] = useState<'props' | 'add' | 'delete' | null>(null);
  // false = explorando; { branch } = estudiando (sin branch, todo el repertorio)
  // Estudiar desde una posición (p. ej. "Entrenar esta posición" en una partida): la rama que empieza ahí.
  const [studying, setStudying] = useState<false | { branch?: string; onlyImportant?: boolean }>(() => {
    if (open.mode !== 'study') return false;
    const branch = open.startAt ? buildTree(open.repertoire).canonical.get(open.startAt) : undefined;
    return branch ? { branch } : {};
  });
  // Se avisa a quien está arriba de si se está estudiando: con una versión nueva, no se recarga en pleno estudio.
  const isStudying = !!studying;
  useEffect(() => { onStudying(isStudying); return () => onStudying(false); }, [isStudying, onStudying]);
  const hasImportant = useMemo(() => [...open.repertoire.moves.values()].some((l) => l.some((m) => m.important)), [open.repertoire]);
  const [stats, setStats] = useState(open.mode === 'stats');
  const [startAt] = useState(open.startAt);
  const [branchTarget, setBranchTarget] = useState<string | null>(null);
  const online = useOnline();
  const cards = [...open.repertoire.moves.values()].some((l) => l.some((m) => m.ours));

  if (studying)
    return (
      <Study key={(studying.branch ?? '') + (studying.onlyImportant ? '*' : '')} repertoireId={open.id} rep={open.repertoire} branch={studying.branch} onlyImportant={studying.onlyImportant}
        title={studying.branch ? t('repertorio.entrenarRama') : studying.onlyImportant ? t('repertorio.estudiarImportante') : t('repertorio.estudiar')}
        subtitle={studying.branch ? `${open.name}: ${lineText(buildTree(open.repertoire), studying.branch)}` : open.name}
        onExit={() => setStudying(false)} onShowTree={() => setStudying(false)}
        onSaveNote={async (epd, note) => { await saveNote(open.id, epd, note); onPatch((r) => withNote(r, epd, note)); }} />
    );

  if (stats)
    return (
      <>
        <div className="rep-header">
          <button className="with-ico" onClick={onBack}><Icon name="back" />{t('repertorio.misRepertorios')}</button>
          <button className="with-ico" onClick={() => setStats(false)} title={t('repertorio.volverArbol', { name: open.name })}><Icon name="tree" />{t('repertorio.verArbol')}</button>
          <h2>{t('repertorio.estadisticas')}</h2>
        </div>
        <Stats repertoire={{ id: open.id, rep: open.repertoire }}
          onTrainAt={(_id, epd) => { const branch = buildTree(open.repertoire).canonical.get(epd); setStats(false); setStudying(branch ? { branch } : {}); }} />
      </>
    );

  return (
    <>
      <div className="rep-header">
        <button className="with-ico" onClick={onBack}><Icon name="back" />{t('repertorio.misRepertorios')}</button>
        <h2>{open.name}</h2>
        <button className="with-ico" onClick={() => setStats(true)}><Icon name="chart" />{t('repertorio.estadisticas')}</button>
        {hasImportant && <button className="with-ico" disabled={!cards} title={t('repertorio.estudiarImportanteTitulo')} onClick={() => setStudying({ onlyImportant: true })}><Icon name="star" />{t('repertorio.importante')}</button>}
        {branchTarget && <button className="train-branch with-ico" disabled={!cards} onClick={() => setStudying({ branch: branchTarget })}><Icon name="play" />{t('explorador.entrenarRama')}</button>}
        <button className="primary with-ico" disabled={!cards} onClick={() => setStudying({})}><Icon name="play" />{t('repertorio.estudiar')}</button>
        <button disabled={!online} title={online ? t('repertorio.propiedades') : needsOnline()} onClick={() => setModal('props')} className="icon" aria-label={t('repertorio.propiedades')}><Icon name="gear" /></button>
        <button disabled={!online} title={online ? t('repertorio.anadirPgn') : needsOnline()} onClick={() => setModal('add')} className="icon" aria-label={t('repertorio.anadirPgn')}><Icon name="upload" /></button>
        <button onClick={() => downloadPgn(open.repertoire, open.name)} disabled={open.repertoire.moves.size === 0} className="icon" title={t('repertorio.exportarPgn')} aria-label={t('repertorio.exportarPgn')}><Icon name="download" /></button>
        <button className="danger icon" disabled={!online} title={online ? t('repertorio.borrar') : needsOnline()} onClick={() => setModal('delete')} aria-label={t('repertorio.borrar')}><Icon name="trash" /></button>
      </div>
      <Explorer key={startAt ?? ''} onBranchTarget={setBranchTarget} rep={open.repertoire} repertoireId={open.id} startAt={startAt} onOpenOther={onOpenOther} canEdit={online} onTrainBranch={(branch) => setStudying({ branch })} onSave={async (moves) => { const saved = await addMoves(open.id, moves, open.repertoire); onPatch((r) => withAdded(r, saved)); }}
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
