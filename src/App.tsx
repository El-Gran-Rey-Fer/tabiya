import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import i18n, { cambiarIdioma, IDIOMAS, type Idioma } from './i18n';
import { Login, signOut } from './components/Auth';
import { Icon, type IconName } from './components/Icon';
import { useThemePref, type ThemePref } from './lib/useTheme';
import { useSoundEnabled } from './lib/sound';
import { NOTATIONS, sanIn, useNotation } from './lib/notation';
import { ALL_RATINGS, ALL_SPEEDS, RATING_TOPS, useLichessLevel } from './lib/explorer';
import type { Session } from '@supabase/supabase-js';
import { OfflineStatus } from './components/OfflineStatus';
import { FeedbackModal } from './components/FeedbackModal';
import { needsOnline, useOnline } from './lib/useOnline';
import { supabase } from './lib/supabase';
import { Explorer } from './components/Explorer';
import { Study } from './components/Study';
import { buildTree, lineText } from './lib/tree';
import { Library } from './components/Library';
import { Today, type PracticeItem, type PracticeMode } from './components/Today';
import { Practice } from './components/Practice';
import { Games } from './components/Games';
import { RepStats } from './components/RepStats';
import { Stats } from './components/Stats';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AddPgnModal, DeleteModal, PropertiesModal } from './components/RepertoireModals';
import { downloadPgn } from './lib/pgnExport';
import { importPgn, type Color, type Repertoire } from './lib/repertoire';
import { addMoves, deleteRepertoire, loadRepertoire, onStale, deleteFrom, promoteMove, markMove } from './lib/store';
import { useSession } from './lib/useSession';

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
  const [error, setError] = useState<string | null>(null);
  const [local, setLocal] = useState(false);
  const [view, setView] = useState<View>('today');
  const [practice, setPractice] = useState<{ mode: PracticeMode; queue: PracticeItem[]; newQueue?: PracticeItem[] } | null>(null);
  const [feedback, setFeedback] = useState(false);
  const [stale, setStale] = useState<string | null>(null);
  useEffect(() => onStale((reason) => setStale(t('errores.copiaLocal', { error: reason }))), [t]);

  async function openRepertoire(id: string, mode?: 'study' | 'stats', startAt?: string) {
    setError(null);
    try {
      const { name, repertoire } = await loadRepertoire(id);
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
  const active = practice ? 'today' : open ? 'reps' : view;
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
            {supabase && <button className="icon" title={t('comun.salir')} aria-label={t('comun.salir')} onClick={signOut}><Icon name="logout" /></button>}
          </div>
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
          {error && <p className="error">{error}</p>}
          {stale && <p className="error stale">{stale} <button className="link" onClick={() => setStale(null)}>{t('comun.cerrar')}</button></p>}
          <ErrorBoundary key={view + (open?.id ?? '') + (practice ? practice.mode : '')} message={t('errores.pantalla')} action={t('errores.volverInicio')} onReset={() => go('today')}>
          {practice && (
            <Practice key={practice.mode + practice.queue.map((q) => q.id).join()} mode={practice.mode} queue={practice.queue}
              onExit={() => go('today')}
              onLearnNew={practice.newQueue?.length ? () => setPractice({ mode: 'new', queue: practice.newQueue! }) : undefined} />
          )}
          {!practice && !open && view === 'today' && (
            <Today onOpen={(id) => { setView('reps'); openRepertoire(id); }} onSeeAll={() => go('reps')}
              onPractice={(mode, queue, newQueue) => setPractice({ mode, queue, newQueue })}
              onOpenAt={(id, epd) => { setView('reps'); openRepertoire(id, undefined, epd); }} />
          )}
          {!practice && !open && view === 'reps' && <Library onOpen={openRepertoire} />}
          {!practice && !open && view === 'stats' && <Stats onOpenAt={(id, epd) => { setView('reps'); openRepertoire(id, undefined, epd); }} onTrainAt={(id, epd) => { setView('reps'); openRepertoire(id, 'study', epd); }} />}
          {!practice && !open && view === 'games' && <Games onOpenAt={(id, epd) => openRepertoire(id, undefined, epd)} onTrainAt={(id, epd) => openRepertoire(id, 'study', epd)} />}
          {!practice && !open && view === 'settings' && <Settings session={session} onFeedback={() => setFeedback(true)} />}
          {!practice && open && (
            <OpenRepertoire
              key={open.id + (open.startAt ?? '')}
              open={open}
              onBack={() => setOpen(null)}
              onReload={() => openRepertoire(open.id)}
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

type View = 'today' | 'reps' | 'games' | 'stats' | 'settings';
const SECTIONS: { view: View; label: 'nav.hoy' | 'nav.repertorios' | 'nav.partidas' | 'nav.estadisticas' | 'nav.ajustes'; icon: IconName }[] = [
  { view: 'today', label: 'nav.hoy', icon: 'home' },
  { view: 'reps', label: 'nav.repertorios', icon: 'book' },
  { view: 'games', label: 'nav.partidas', icon: 'clock' },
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

/** Nivel y ritmos de los rivales de Lichess que cuentan: porcentajes, huecos y orden por frecuencia. */
function LichessLevelPicker() {
  const { t } = useTranslation();
  const [level, setLevel] = useLichessLevel();
  // Topes de los tramos de Lichess: el tramo i va de STOPS[i] a STOPS[i + 1]. El último, sin tope.
  const STOPS = [ALL_RATINGS[0], ...RATING_TOPS];
  const lo = ALL_RATINGS.indexOf(level.ratings[0]);
  const hi = ALL_RATINGS.indexOf(level.ratings[level.ratings.length - 1]) + 1;
  const setRange = (l: number, h: number) => { if (l < h) setLevel({ ...level, ratings: ALL_RATINGS.slice(l, h) }); };
  const label = (i: number) => (i === STOPS.length - 1 ? t('ajustes.sinTope') : String(STOPS[i]));
  const pct = (i: number) => `${(i / (STOPS.length - 1)) * 100}%`;
  const toggleSpeed = (s: string) => {
    const speeds = level.speeds.includes(s) ? level.speeds.filter((x) => x !== s) : [...level.speeds, s];
    if (speeds.length) setLevel({ ...level, speeds });
  };
  return (
    <section className="lichess-level">
      <span className="theme-label">{t('ajustes.nivelLichess')}</span>
      <p className="level-value">{hi === STOPS.length - 1 ? (lo === 0 ? t('ajustes.eloTodos') : t('ajustes.eloDesdeN', { desde: label(lo) })) : t('ajustes.eloRango', { desde: label(lo), hasta: label(hi) })}</p>
      <div className="range2">
        <div className="range2-track"><div style={{ left: pct(lo), right: `calc(100% - ${pct(hi)})` }} /></div>
        <input type="range" min={0} max={STOPS.length - 1} step={1} value={lo} aria-label={t('ajustes.eloDesde')} aria-valuetext={label(lo)}
          onChange={(e) => setRange(Math.min(Number(e.target.value), hi - 1), hi)} />
        <input type="range" min={0} max={STOPS.length - 1} step={1} value={hi} aria-label={t('ajustes.eloHasta')} aria-valuetext={label(hi)}
          onChange={(e) => setRange(lo, Math.max(Number(e.target.value), lo + 1))} />
      </div>
      <div className="range2-ticks" aria-hidden="true">
        {STOPS.map((_, i) => <span key={i} style={{ left: pct(i) }} className={i >= lo && i <= hi ? 'in' : ''}>{i === STOPS.length - 1 ? '∞' : STOPS[i]}</span>)}
      </div>
      <div className="level-speeds" role="group" aria-label={t('ajustes.ritmos')}>
        {ALL_SPEEDS.map((s) => (
          <button key={s} className="chip-toggle" aria-pressed={level.speeds.includes(s)} onClick={() => toggleSpeed(s)}>{t(`ritmo.${s}` as never)}</button>
        ))}
      </div>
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
      <LichessLevelPicker />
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
        {supabase && <button className="with-ico" style={{ justifySelf: 'start' }} onClick={signOut}><Icon name="logout" />{t('comun.salir')}</button>}
      </section>
    </div>
  );
}

function OpenRepertoire({ open, onBack, onReload }: {
  open: Open; onBack: () => void; onReload: () => Promise<void>;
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
  const hasImportant = useMemo(() => [...open.repertoire.moves.values()].some((l) => l.some((m) => m.important)), [open.repertoire]);
  const [stats, setStats] = useState(open.mode === 'stats');
  const [startAt, setStartAt] = useState(open.startAt);
  const online = useOnline();
  const cards = [...open.repertoire.moves.values()].some((l) => l.some((m) => m.ours));

  if (studying)
    return (
      <Study key={(studying.branch ?? '') + (studying.onlyImportant ? '*' : '')} repertoireId={open.id} rep={open.repertoire} branch={studying.branch} onlyImportant={studying.onlyImportant}
        title={studying.branch ? t('repertorio.entrenarRama') : studying.onlyImportant ? t('repertorio.estudiarImportante') : t('repertorio.estudiar')}
        subtitle={studying.branch ? `${open.name}: ${lineText(buildTree(open.repertoire), studying.branch)}` : open.name}
        onExit={() => setStudying(false)} onShowTree={() => setStudying(false)} />
    );

  if (stats)
    return (
      <>
        <div className="rep-header">
          <button className="with-ico" onClick={onBack}><Icon name="back" />{t('repertorio.misRepertorios')}</button>
          <button className="with-ico" onClick={() => setStats(false)} title={t('repertorio.volverArbol', { name: open.name })}><Icon name="tree" />{t('repertorio.verArbol')}</button>
          <h2>{t('repertorio.estadisticas')}</h2>
        </div>
        <RepStats repertoireId={open.id} rep={open.repertoire} onOpenAt={(epd) => { setStartAt(epd); setStats(false); }} />
      </>
    );

  return (
    <>
      <div className="rep-header">
        <button className="with-ico" onClick={onBack}><Icon name="back" />{t('repertorio.misRepertorios')}</button>
        <h2>{open.name}</h2>
        <button className="with-ico" onClick={() => setStats(true)}><Icon name="chart" />{t('repertorio.estadisticas')}</button>
        {hasImportant && <button className="with-ico" disabled={!cards} title={t('repertorio.estudiarImportanteTitulo')} onClick={() => setStudying({ onlyImportant: true })}><Icon name="star" />{t('repertorio.importante')}</button>}
        <button className="primary with-ico" disabled={!cards} onClick={() => setStudying({})}><Icon name="play" />{t('repertorio.estudiar')}</button>
        <button disabled={!online} title={online ? t('repertorio.propiedades') : needsOnline()} onClick={() => setModal('props')} className="icon" aria-label={t('repertorio.propiedades')}><Icon name="gear" /></button>
        <button disabled={!online} title={online ? t('repertorio.anadirPgn') : needsOnline()} onClick={() => setModal('add')} className="icon" aria-label={t('repertorio.anadirPgn')}><Icon name="upload" /></button>
        <button onClick={() => downloadPgn(open.repertoire, open.name)} disabled={open.repertoire.moves.size === 0} className="icon" title={t('repertorio.exportarPgn')} aria-label={t('repertorio.exportarPgn')}><Icon name="download" /></button>
        <button className="danger icon" disabled={!online} title={online ? t('repertorio.borrar') : needsOnline()} onClick={() => setModal('delete')} aria-label={t('repertorio.borrar')}><Icon name="trash" /></button>
      </div>
      <Explorer key={startAt ?? ''} rep={open.repertoire} repertoireId={open.id} startAt={startAt} canEdit={online} onTrainBranch={(branch) => setStudying({ branch })} onSave={async (moves) => { await addMoves(open.id, moves, open.repertoire); await onReload(); }}
        onDelete={async (move) => { const gone = await deleteFrom(open.id, open.repertoire, move); await onReload(); return gone; }}
        onRestore={async (moves) => { await addMoves(open.id, moves); await onReload(); }}
        onPromote={async (move) => { await promoteMove(open.id, open.repertoire, move); await onReload(); }}
        onMark={async (move, mark) => { await markMove(open.id, move, mark); await onReload(); }} />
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
