import { useRef, useState } from 'react';
import { Chess } from 'chessops/chess';
import { Modal } from './Modal';
import { detectColor, emptyRepertoire, importPgn, newMoves, type Color, type RepMove, type Repertoire } from '../lib/repertoire';
import { addMoves, saveRepertoire, updateRepertoire } from '../lib/store';

const COLOR_NAME: Record<Color, string> = { white: 'blancas', black: 'negras' };
const ourCount = (moves: RepMove[]) => moves.filter((m) => m.ours).length;
const allMoves = (rep: Repertoire) => [...rep.moves.values()].flat();
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface LoadedPgn {
  fileName: string;
  text: string;
  detected?: Color;
}

function PgnPicker({ loaded, onLoad }: { loaded: LoadedPgn | null; onLoad: (p: LoadedPgn) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="pgn-picker">
      <input ref={input} type="file" accept=".pgn,text/plain" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        const text = await f.text();
        onLoad({ fileName: f.name, text, detected: detectColor(text) });
        e.target.value = '';
      }} />
      <button className="primary" onClick={() => input.current?.click()}>⬆ Importar desde PGN</button>
      {loaded && <span className="muted">{loaded.fileName}</span>}
    </div>
  );
}

/** Nuevo repertorio: nombre, color y, si se quiere, un PGN. Sin PGN se crea vacío. */
export function NewRepertoireModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  const [color, setColor] = useState<Color | null>(null);
  const [pgn, setPgn] = useState<LoadedPgn | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const parsed = pgn && color ? importPgn(pgn.text, color) : null;
  const mismatch = pgn?.detected && color && pgn.detected !== color;

  async function create() {
    if (!color) return;
    setBusy(true);
    setError(null);
    try {
      let rep: Repertoire;
      if (parsed) {
        if (!parsed.repertoire || parsed.repertoire.moves.size === 0) throw new Error('El PGN no tiene jugadas que se puedan leer');
        rep = parsed.repertoire;
      } else rep = emptyRepertoire(color, Chess.default());
      onCreated(await saveRepertoire(name.trim(), rep));
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Añadir nuevo repertorio"
      onClose={onClose}
      footer={<>
        <button onClick={onClose}>Cancelar</button>
        <button className="primary" disabled={!name.trim() || !color || busy} onClick={create}>{busy ? 'Creando…' : 'Crear'}</button>
      </>}
    >
      <input autoFocus placeholder="Nombre del repertorio" value={name} onChange={(e) => setName(e.target.value)} />

      <fieldset>
        <legend>Color del repertorio</legend>
        {(['white', 'black'] as Color[]).map((c) => (
          <label key={c}><input type="radio" name="color" checked={color === c} onChange={() => setColor(c)} /> {c === 'white' ? 'Blancas' : 'Negras'}</label>
        ))}
      </fieldset>

      <PgnPicker loaded={pgn} onLoad={(p) => {
        setPgn(p);
        if (!name.trim()) setName(p.fileName.replace(/\.pgn$/i, ''));
        if (!color && p.detected) setColor(p.detected);
      }} />
      {pgn?.detected && color === pgn.detected && <p className="muted">Por las variantes, parece un repertorio de {COLOR_NAME[pgn.detected]}.</p>}
      {mismatch && <p className="error">Ojo: por las variantes, parece un repertorio de {COLOR_NAME[pgn!.detected!]}, no de {COLOR_NAME[color!]}.</p>}
      {parsed?.repertoire && <p className="muted">{ourCount(allMoves(parsed.repertoire))} jugadas tuyas en {parsed.games} {parsed.games === 1 ? 'partida' : 'partidas'}.</p>}
      {parsed && parsed.errors.length > 0 && <p className="error">{parsed.errors.length} jugadas no se pudieron leer y se ignorarán.</p>}
      {!pgn && <p className="muted">Sin PGN se crea vacío, para añadir líneas más adelante.</p>}
      {error && <p className="error">{error}</p>}
    </Modal>
  );
}

/** Añade las líneas de un PGN a un repertorio que ya existe. */
export function AddPgnModal({ id, name, rep, onClose, onAdded }: {
  id: string; name: string; rep: Repertoire; onClose: () => void; onAdded: () => void;
}) {
  const [pgn, setPgn] = useState<LoadedPgn | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const parsed = pgn ? importPgn(pgn.text, rep.color) : null;
  const fresh = parsed?.repertoire ? newMoves(rep, parsed.repertoire) : [];
  const total = parsed?.repertoire ? ourCount(allMoves(parsed.repertoire)) : 0;
  const freshOurs = ourCount(fresh);

  async function add() {
    setBusy(true);
    setError(null);
    try {
      await addMoves(id, fresh);
      onAdded();
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`Añadir líneas a "${name}"`}
      onClose={onClose}
      footer={<>
        <button onClick={onClose}>Cancelar</button>
        <button className="primary" disabled={fresh.length === 0 || busy} onClick={add}>{busy ? 'Añadiendo…' : 'Añadir'}</button>
      </>}
    >
      <p className="muted">Repertorio de {COLOR_NAME[rep.color]}. Solo se añaden las jugadas que no estén ya.</p>
      <PgnPicker loaded={pgn} onLoad={setPgn} />
      {pgn?.detected && pgn.detected !== rep.color && (
        <p className="error">Ojo: por las variantes, este PGN parece de {COLOR_NAME[pgn.detected]}.</p>
      )}
      {parsed && <p>{freshOurs} jugadas tuyas nuevas · {total - freshOurs} ya estaban en el repertorio{fresh.length > freshOurs && ` (y ${fresh.length - freshOurs} respuestas nuevas del rival)`}</p>}
      {parsed && parsed.errors.length > 0 && <p className="error">{parsed.errors.length} jugadas no se pudieron leer y se ignorarán.</p>}
      {error && <p className="error">{error}</p>}
    </Modal>
  );
}

export function DeleteModal({ name, onClose, onConfirm }: { name: string; onClose: () => void; onConfirm: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title="Borrar repertorio"
      onClose={onClose}
      footer={<>
        <button onClick={onClose}>Cancelar</button>
        <button className="danger" disabled={busy} onClick={async () => {
          setBusy(true);
          try { await onConfirm(); } catch (e) { setError(errMsg(e)); setBusy(false); }
        }}>{busy ? 'Borrando…' : 'Borrar'}</button>
      </>}
    >
      <p>¿Seguro que quieres borrar <strong>{name}</strong>? Se borrarán todas sus líneas y no se puede deshacer.</p>
      {error && <p className="error">{error}</p>}
    </Modal>
  );
}

/** Propiedades de un repertorio: nombre y color. */
export function PropertiesModal({ id, name, color, onClose, onSaved }: {
  id: string; name: string; color: Color; onClose: () => void; onSaved: (name: string, color: Color) => void;
}) {
  const [newName, setNewName] = useState(name);
  const [newColor, setNewColor] = useState<Color>(color);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = newName.trim() !== name || newColor !== color;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await updateRepertoire(id, { name: newName.trim(), color: newColor !== color ? newColor : undefined });
      onSaved(newName.trim(), newColor);
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Propiedades del repertorio"
      onClose={onClose}
      footer={<>
        <button onClick={onClose}>Cancelar</button>
        <button className="primary" disabled={!newName.trim() || !changed || busy} onClick={save}>{busy ? 'Guardando…' : 'Guardar'}</button>
      </>}
    >
      <input autoFocus placeholder="Nombre del repertorio" value={newName} onChange={(e) => setNewName(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && newName.trim() && changed && !busy) save(); }} />
      <fieldset>
        <legend>Color del repertorio</legend>
        {(['white', 'black'] as Color[]).map((c) => (
          <label key={c}><input type="radio" name="edit-color" checked={newColor === c} onChange={() => setNewColor(c)} /> {c === 'white' ? 'Blancas' : 'Negras'}</label>
        ))}
      </fieldset>
      {newColor !== color && (
        <p className="error">Al cambiar a {COLOR_NAME[newColor]}, las jugadas que eran tuyas pasarán a ser del rival y al revés.</p>
      )}
      {error && <p className="error">{error}</p>}
    </Modal>
  );
}

interface BatchEntry {
  key: string;
  fileName: string;
  text: string;
  name: string;
  color: Color | null;
  detected?: Color;
}

/** Importa varios PGN de una vez: cada archivo es un repertorio nuevo. */
export function ImportManyModal({ existingNames, onClose, onDone }: {
  existingNames: string[]; onClose: () => void; onDone: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [entries, setEntries] = useState<BatchEntry[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ name: string; error: string }[]>([]);

  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  const parsed = entries.map((e) => (e.color ? importPgn(e.text, e.color) : null));
  const ready = entries.length > 0 && entries.every((e, i) => e.name.trim() && e.color && parsed[i]?.repertoire?.moves.size);

  const update = (key: string, change: Partial<BatchEntry>) =>
    setEntries((list) => list.map((e) => (e.key === key ? { ...e, ...change } : e)));

  async function load(files: FileList) {
    const loaded = await Promise.all([...files].map(async (f, i) => {
      const text = await f.text();
      const detected = detectColor(text);
      return { key: `${Date.now()}-${i}-${f.name}`, fileName: f.name, text, name: f.name.replace(/\.pgn$/i, ''), color: detected ?? null, detected };
    }));
    setEntries((list) => [...list, ...loaded]);
  }

  async function create() {
    const errors: { name: string; error: string }[] = [];
    const left: BatchEntry[] = [];
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      setBusy(`Creando ${i + 1} de ${entries.length}…`);
      try {
        await saveRepertoire(e.name.trim(), parsed[i]!.repertoire!);
      } catch (err) {
        errors.push({ name: e.name, error: errMsg(err) });
        left.push(e);
      }
    }
    setBusy(null);
    if (errors.length === 0) return onDone();
    // Se quedan en la lista solo los que fallaron, para poder reintentar.
    setEntries(left);
    setFailed(errors);
  }

  return (
    <Modal
      title="Importar varios repertorios"
      onClose={busy ? () => {} : onClose}
      footer={<>
        <button onClick={onClose} disabled={!!busy}>Cancelar</button>
        <button className="primary" disabled={!ready || !!busy} onClick={create}>
          {busy ?? `Crear ${entries.length || ''} ${entries.length === 1 ? 'repertorio' : 'repertorios'}`}
        </button>
      </>}
    >
      <p className="muted">Cada archivo PGN se convierte en un repertorio. Puedes cambiar el nombre y el color antes de crearlos.</p>
      <input ref={input} type="file" accept=".pgn,text/plain" multiple hidden onChange={async (e) => {
        if (e.target.files?.length) await load(e.target.files);
        e.target.value = '';
      }} />
      <button className="primary" disabled={!!busy} onClick={() => input.current?.click()}>
        ⬆ {entries.length ? 'Añadir más archivos' : 'Elegir archivos PGN'}
      </button>

      {entries.length > 0 && (
        <ul className="batch-list">
          {entries.map((e, i) => {
            const p = parsed[i];
            const ours = p?.repertoire ? ourCount(allMoves(p.repertoire)) : 0;
            const dup = taken.has(e.name.trim().toLowerCase())
              || entries.some((o) => o.key !== e.key && o.name.trim().toLowerCase() === e.name.trim().toLowerCase());
            return (
              <li key={e.key} className="batch-item">
                <div className="batch-row">
                  <input aria-label={`Nombre para ${e.fileName}`} value={e.name} disabled={!!busy}
                    onChange={(ev) => update(e.key, { name: ev.target.value })} />
                  <select aria-label={`Color de ${e.fileName}`} value={e.color ?? ''} disabled={!!busy}
                    onChange={(ev) => update(e.key, { color: ev.target.value as Color })}>
                    {!e.color && <option value="" disabled>Color…</option>}
                    <option value="white">Blancas</option>
                    <option value="black">Negras</option>
                  </select>
                  <button className="icon" title="Quitar de la lista" aria-label={`Quitar ${e.fileName}`} disabled={!!busy}
                    onClick={() => setEntries((list) => list.filter((o) => o.key !== e.key))}>✕</button>
                </div>
                <div className="batch-info">
                  {!e.color && <span className="error">No se ve claro el color: elígelo.</span>}
                  {e.color && p?.repertoire && <span className="muted">{ours} jugadas tuyas</span>}
                  {e.color && !p?.repertoire?.moves.size && <span className="error">No tiene jugadas que se puedan leer</span>}
                  {e.detected && e.color && e.detected !== e.color && <span className="error">Por las variantes parece de {COLOR_NAME[e.detected]}</span>}
                  {p && p.errors.length > 0 && <span className="error">{p.errors.length} jugadas ilegibles, se ignorarán</span>}
                  {dup && <span className="muted">Ya hay otro con este nombre</span>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {failed.length > 0 && (
        <p className="error">No se pudieron crear: {failed.map((f) => `${f.name} (${f.error})`).join(', ')}. El resto sí se ha creado.</p>
      )}
    </Modal>
  );
}
