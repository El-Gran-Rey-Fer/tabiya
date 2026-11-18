import { useState } from 'react';
import { Auth } from './components/Auth';
import { Explorer } from './components/Explorer';
import { Library } from './components/Library';
import { AddPgnModal, DeleteModal } from './components/RepertoireModals';
import { importPgn, type Color, type Repertoire } from './lib/repertoire';
import { deleteRepertoire, loadRepertoire, renameRepertoire } from './lib/store';
import { useSession } from './lib/useSession';

interface Open {
  id: string;
  name: string;
  repertoire: Repertoire;
}

export default function App() {
  const session = useSession();
  const [open, setOpen] = useState<Open | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function openRepertoire(id: string) {
    setError(null);
    try {
      const { name, repertoire } = await loadRepertoire(id);
      setOpen({ id, name, repertoire });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="app">
      <header>
        <h1>Tabiya</h1>
        <Auth session={session} />
      </header>
      {error && <p className="error">{error}</p>}

      {session && !open && <Library onOpen={openRepertoire} />}
      {session && open && (
        <OpenRepertoire
          key={open.id}
          open={open}
          onBack={() => setOpen(null)}
          onRenamed={(name) => setOpen({ ...open, name })}
          onReload={() => openRepertoire(open.id)}
        />
      )}
      {session === null && <LocalMode />}
    </div>
  );
}

function OpenRepertoire({ open, onBack, onRenamed, onReload }: {
  open: Open; onBack: () => void; onRenamed: (name: string) => void; onReload: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(open.name);
  const [modal, setModal] = useState<'add' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = (fn: () => Promise<void>) => fn().catch((e) => setError(e instanceof Error ? e.message : String(e)));

  return (
    <>
      <div className="rep-header">
        <button onClick={onBack}>← Mis repertorios</button>
        {editing ? (
          <form onSubmit={(e) => { e.preventDefault(); run(async () => { await renameRepertoire(open.id, name.trim()); onRenamed(name.trim()); setEditing(false); }); }}>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
            <button type="submit" disabled={!name.trim()}>Guardar</button>
            <button type="button" onClick={() => { setName(open.name); setEditing(false); }}>Cancelar</button>
          </form>
        ) : (
          <>
            <h2>{open.name}</h2>
            <button onClick={() => setEditing(true)}>Renombrar</button>
          </>
        )}
        <button onClick={() => setModal('add')}>Añadir PGN</button>
        <button onClick={() => setModal('delete')}>Borrar</button>
      </div>
      {error && <p className="error">{error}</p>}
      <Explorer key={open.repertoire.moves.size} rep={open.repertoire} />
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
      <p className="muted">Entra con tu email para guardar tus repertorios. Mientras tanto puedes probar con un PGN; no se guardará.</p>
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
