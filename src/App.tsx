import { useState } from 'react';
import { Login, signOut } from './components/Auth';
import { Icon, type IconName } from './components/Icon';
import { useThemePref, type ThemePref } from './lib/useTheme';
import type { Session } from '@supabase/supabase-js';
import { OfflineStatus } from './components/OfflineStatus';
import { NEEDS_ONLINE, useOnline } from './lib/useOnline';
import { supabase } from './lib/supabase';
import { Explorer } from './components/Explorer';
import { Study } from './components/Study';
import { buildTree, lineText } from './lib/tree';
import { Library } from './components/Library';
import { Today, type PracticeItem, type PracticeMode } from './components/Today';
import { Practice } from './components/Practice';
import { Games } from './components/Games';
import { RepStats } from './components/RepStats';
import { AddPgnModal, DeleteModal, PropertiesModal } from './components/RepertoireModals';
import { downloadPgn } from './lib/pgnExport';
import { importPgn, type Color, type Repertoire } from './lib/repertoire';
import { addMoves, deleteRepertoire, loadRepertoire } from './lib/store';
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
  const session = useSession();
  const [open, setOpen] = useState<Open | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [local, setLocal] = useState(false);
  const [view, setView] = useState<View>('today');
  const [practice, setPractice] = useState<{ mode: PracticeMode; queue: PracticeItem[]; newQueue?: PracticeItem[] } | null>(null);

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
          {supabase && <button onClick={() => setLocal(false)}>Entrar</button>}
          {!supabase && <span className="muted">Sin servidor configurado: modo local</span>}
        </header>
        <LocalMode />
      </div>
    );

  const go = (v: View) => { setOpen(null); setPractice(null); setView(v); };
  const active = practice ? 'today' : open ? 'reps' : view;
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><img src="/logo.png" alt="" /><span>Tabiya</span></div>
        <nav className="side-nav" aria-label="Principal">
          {SECTIONS.map((s) => (
            <button key={s.view} className={active === s.view ? 'active' : ''} aria-current={active === s.view ? 'page' : undefined} onClick={() => go(s.view)}>
              <Icon name={s.icon} size={20} />{s.label}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <OfflineStatus />
          <ThemePicker />
          <div className="account">
            <span title={session.user.email}>{session.user.email}</span>
            {supabase && <button className="icon" title="Salir" aria-label="Salir" onClick={signOut}><Icon name="logout" /></button>}
          </div>
        </div>
      </aside>
      <div className="content">
        <div className="topbar">
          <div className="brand"><img src="/logo.png" alt="" /><span>Tabiya</span></div>
          <span style={{ flex: 1 }} />
          <OfflineStatus />
        </div>
        <div className="app">
          {error && <p className="error">{error}</p>}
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
          {!practice && !open && view === 'games' && <Games onOpenAt={(id, epd) => openRepertoire(id, undefined, epd)} />}
          {!practice && !open && view === 'settings' && <Settings session={session} />}
          {!practice && open && (
            <OpenRepertoire
              key={open.id + (open.startAt ?? '')}
              open={open}
              onBack={() => setOpen(null)}
              onReload={() => openRepertoire(open.id)}
            />
          )}
        </div>
      </div>
      <nav className="bottom-nav" aria-label="Principal">
        {SECTIONS.map((s) => (
          <button key={s.view} className={active === s.view ? 'active' : ''} aria-current={active === s.view ? 'page' : undefined} onClick={() => go(s.view)}>
            <Icon name={s.icon} size={24} />{s.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

type View = 'today' | 'reps' | 'games' | 'settings';
const SECTIONS: { view: View; label: string; icon: IconName }[] = [
  { view: 'today', label: 'Hoy', icon: 'home' },
  { view: 'reps', label: 'Repertorios', icon: 'book' },
  { view: 'games', label: 'Partidas', icon: 'clock' },
  { view: 'settings', label: 'Ajustes', icon: 'gear' },
];

const THEMES: { value: ThemePref; label: string }[] = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
  { value: 'auto', label: 'Auto' },
];

/** Claro, oscuro o el del sistema. */
function ThemePicker() {
  const [pref, setPref] = useThemePref();
  return (
    <div className="theme">
      <span className="theme-label" id="tema">Tema</span>
      <div className="theme-pick" role="radiogroup" aria-labelledby="tema">
        {THEMES.map((t) => (
          <button key={t.value} role="radio" aria-checked={pref === t.value} onClick={() => setPref(t.value)}>{t.label}</button>
        ))}
      </div>
    </div>
  );
}

function Settings({ session }: { session: Session }) {
  return (
    <div className="settings">
      <h2>Ajustes</h2>
      <section>
        <ThemePicker />
        <p className="muted" style={{ margin: 0 }}>En automático, sigue el tema del sistema de este dispositivo.</p>
      </section>
      <section>
        <h3>Cuenta</h3>
        <span>{session.user.email}</span>
        {supabase && <button className="with-ico" style={{ justifySelf: 'start' }} onClick={signOut}><Icon name="logout" />Salir</button>}
      </section>
    </div>
  );
}

function OpenRepertoire({ open, onBack, onReload }: {
  open: Open; onBack: () => void; onReload: () => Promise<void>;
}) {
  const [modal, setModal] = useState<'props' | 'add' | 'delete' | null>(null);
  // false = explorando; { branch } = estudiando (sin branch, todo el repertorio)
  const [studying, setStudying] = useState<false | { branch?: string }>(open.mode === 'study' ? {} : false);
  const [stats, setStats] = useState(open.mode === 'stats');
  const [startAt, setStartAt] = useState(open.startAt);
  const online = useOnline();
  const cards = [...open.repertoire.moves.values()].some((l) => l.some((m) => m.ours));

  if (studying)
    return (
      <>
        <div className="rep-header">
          <button className="with-ico" onClick={onBack}><Icon name="back" />Mis repertorios</button>
          <button className="with-ico" onClick={() => setStudying(false)} title={`Volver al árbol de ${open.name}`}><Icon name="tree" />Ver el árbol</button>
          <h2>{studying.branch ? 'Entrenar rama' : 'Estudiar'}</h2>
          {studying.branch && <span className="muted">{lineText(buildTree(open.repertoire), studying.branch)}</span>}
        </div>
        <Study key={studying.branch ?? ''} repertoireId={open.id} rep={open.repertoire} branch={studying.branch} onExit={() => setStudying(false)} />
      </>
    );

  if (stats)
    return (
      <>
        <div className="rep-header">
          <button className="with-ico" onClick={onBack}><Icon name="back" />Mis repertorios</button>
          <button className="with-ico" onClick={() => setStats(false)} title={`Volver al árbol de ${open.name}`}><Icon name="tree" />Ver el árbol</button>
          <h2>Estadísticas</h2>
        </div>
        <RepStats repertoireId={open.id} rep={open.repertoire} onOpenAt={(epd) => { setStartAt(epd); setStats(false); }} />
      </>
    );

  return (
    <>
      <div className="rep-header">
        <button className="with-ico" onClick={onBack}><Icon name="back" />Mis repertorios</button>
        <h2>{open.name}</h2>
        <button className="with-ico" onClick={() => setStats(true)}><Icon name="chart" />Estadísticas</button>
        <button className="primary with-ico" disabled={!cards} onClick={() => setStudying({})}><Icon name="play" />Estudiar</button>
        <button disabled={!online} title={online ? 'Propiedades' : NEEDS_ONLINE} onClick={() => setModal('props')} className="icon" aria-label="Propiedades"><Icon name="gear" /></button>
        <button disabled={!online} title={online ? 'Añadir líneas desde PGN' : NEEDS_ONLINE} onClick={() => setModal('add')} className="icon" aria-label="Añadir líneas desde PGN"><Icon name="upload" /></button>
        <button onClick={() => downloadPgn(open.repertoire, open.name)} disabled={open.repertoire.moves.size === 0} className="icon" title="Exportar a PGN" aria-label="Exportar a PGN"><Icon name="download" /></button>
        <button className="danger icon" disabled={!online} title={online ? 'Borrar repertorio' : NEEDS_ONLINE} onClick={() => setModal('delete')} aria-label="Borrar repertorio"><Icon name="trash" /></button>
      </div>
      <Explorer key={startAt ?? ''} rep={open.repertoire} repertoireId={open.id} startAt={startAt} canEdit={online} onTrainBranch={(branch) => setStudying({ branch })} onSave={async (moves) => { await addMoves(open.id, moves); await onReload(); }} />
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
  const [color, setColor] = useState<Color>('white');
  const [rep, setRep] = useState<Repertoire | null>(null);
  return (
    <>
      <p className="muted">Modo de prueba: sube un PGN para verlo como árbol. No se guarda nada; entra con tu cuenta para guardar tus repertorios.</p>
      <section className="import">
        <select value={color} onChange={(e) => setColor(e.target.value as Color)}>
          <option value="white">Juego con blancas</option>
          <option value="black">Juego con negras</option>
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
