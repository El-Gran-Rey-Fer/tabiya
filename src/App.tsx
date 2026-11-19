import { useState } from 'react';
import { Login, SessionBadge } from './components/Auth';
import { OfflineStatus } from './components/OfflineStatus';
import { NEEDS_ONLINE, useOnline } from './lib/useOnline';
import { supabase } from './lib/supabase';
import { Explorer } from './components/Explorer';
import { Study } from './components/Study';
import { buildTree, lineText } from './lib/tree';
import { Library } from './components/Library';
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
  const [view, setView] = useState<'reps' | 'games'>('reps');

  async function openRepertoire(id: string, mode?: 'study' | 'stats', startAt?: string) {
    setError(null);
    try {
      const { name, repertoire } = await loadRepertoire(id);
      setOpen({ id, name, repertoire, mode, startAt });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="app">
      {session === null && supabase && !local ? null : (
        <header>
          <h1>Tabiya</h1>
          {session && (
            <nav className="tabs">
              <button className={view === 'reps' && !open ? 'active' : ''} onClick={() => { setOpen(null); setView('reps'); }}>Repertorios</button>
              <button className={view === 'games' && !open ? 'active' : ''} onClick={() => { setOpen(null); setView('games'); }}>Partidas</button>
            </nav>
          )}
          <OfflineStatus />
          {session && <SessionBadge session={session} />}
          {session === null && supabase && <button onClick={() => setLocal(false)}>Entrar</button>}
          {!supabase && <span className="muted">Sin servidor configurado: modo local</span>}
        </header>
      )}
      {error && <p className="error">{error}</p>}

      {session && !open && view === 'reps' && <Library onOpen={openRepertoire} />}
      {session && !open && view === 'games' && <Games onOpenAt={(id, epd) => openRepertoire(id, undefined, epd)} />}
      {session && open && (
        <OpenRepertoire
          key={open.id + (open.startAt ?? '')}
          open={open}
          onBack={() => setOpen(null)}
          onReload={() => openRepertoire(open.id)}
        />
      )}
      {session === null && supabase && !local && <Login onTryLocal={() => setLocal(true)} />}
      {session === null && (local || !supabase) && <LocalMode />}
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
          <button onClick={onBack}>← Mis repertorios</button>
          <button onClick={() => setStudying(false)} title="Volver al árbol del repertorio">Ver {open.name}</button>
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
          <button onClick={onBack}>← Mis repertorios</button>
          <button onClick={() => setStats(false)} title="Volver al árbol del repertorio">Ver {open.name}</button>
          <h2>Estadísticas</h2>
        </div>
        <RepStats repertoireId={open.id} rep={open.repertoire} onOpenAt={(epd) => { setStartAt(epd); setStats(false); }} />
      </>
    );

  return (
    <>
      <div className="rep-header">
        <button onClick={onBack}>← Mis repertorios</button>
        <h2>{open.name}</h2>
        <button onClick={() => setStats(true)}>📊 Estadísticas</button>
        <button className="primary" disabled={!cards} onClick={() => setStudying({})}>▶ Estudiar</button>
        <button disabled={!online} title={online ? undefined : NEEDS_ONLINE} onClick={() => setModal('props')}>⚙ Propiedades</button>
        <button disabled={!online} title={online ? undefined : NEEDS_ONLINE} onClick={() => setModal('add')}>Añadir PGN</button>
        <button onClick={() => downloadPgn(open.repertoire, open.name)} disabled={open.repertoire.moves.size === 0}>⬇ Exportar PGN</button>
        <button className="danger" disabled={!online} title={online ? undefined : NEEDS_ONLINE} onClick={() => setModal('delete')}>🗑 Borrar</button>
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
