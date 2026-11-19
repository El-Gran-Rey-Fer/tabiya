import { useEffect, useRef, useState } from 'react';
import { Chess } from 'chessops/chess';
import { Modal } from './Modal';
import { Icon } from './Icon';
import { chaptersColor, detectColor, emptyRepertoire, importPgn, lichessStudyId, newMoves, pgnChapters, type Color, type PgnChapter, type RepMove, type Repertoire } from '../lib/repertoire';
import { fetchLichessStudy } from '../lib/gamesStore';
import { loadOpenings, suggestName } from '../lib/openings';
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
      <button className="primary with-ico" onClick={() => input.current?.click()}><Icon name="upload" />Importar desde PGN</button>
      {loaded && <span className="muted">{loaded.fileName}</span>}
    </div>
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

interface Entry {
  key: string;
  /** De dónde viene: nombre del archivo o "Lichess" */
  source: string;
  text: string;
  name: string;
  color: Color | null;
  detected?: Color;
  chapters: PgnChapter[];
}

let seq = 0;
const newKey = () => `e${++seq}`;

function entryFrom(source: string, text: string, fallbackName: string): Entry {
  const { study, chapters } = pgnChapters(text);
  const detected = chaptersColor(chapters) ?? detectColor(text);
  return { key: newKey(), source, text, name: study ?? fallbackName, color: detected ?? null, detected, chapters };
}

/**
 * Añadir repertorios: uno vacío (nombre y color), o uno por cada PGN elegido
 * o estudio de Lichess traído. Un PGN con varios capítulos puede quedarse
 * como un solo repertorio o separarse en uno por capítulo.
 */
export function AddRepertoiresModal({ existingNames, onClose, onCreated }: {
  existingNames: string[]; onClose: () => void; onCreated: (ids: string[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [emptyName, setEmptyName] = useState('');
  const [emptyColor, setEmptyColor] = useState<Color | null>(null);
  const [url, setUrl] = useState('');
  const [fetching, setFetching] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const created = useRef<string[]>([]);
  const [namesReady, setNamesReady] = useState(false);
  useEffect(() => { loadOpenings().then(() => setNamesReady(true)); }, []);

  // Leer un PGN grande cuesta: se guarda por archivo y color, no en cada tecla.
  const cache = useRef(new Map<string, ReturnType<typeof importPgn>>());
  const parse = (e: Entry) => {
    if (!e.color) return null;
    const k = `${e.key}:${e.color}`;
    if (!cache.current.has(k)) cache.current.set(k, importPgn(e.text, e.color));
    return cache.current.get(k)!;
  };

  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  const parsed = entries.map(parse);
  const empty = entries.length === 0;
  const ready = empty
    ? !!emptyName.trim() && !!emptyColor
    : entries.every((e, i) => e.name.trim() && e.color && parsed[i]?.repertoire?.moves.size);

  const update = (key: string, change: Partial<Entry>) =>
    setEntries((list) => list.map((e) => (e.key === key ? { ...e, ...change } : e)));

  async function loadFiles(files: FileList) {
    const loaded = await Promise.all([...files].map(async (f) => entryFrom(f.name, await f.text(), f.name.replace(/\.pgn$/i, ''))));
    setEntries((list) => [...list, ...loaded]);
  }

  async function loadStudy() {
    const id = lichessStudyId(url);
    if (!id) return setError('Ese enlace no parece de un estudio de Lichess (lichess.org/study/...).');
    setFetching(true);
    setError(null);
    try {
      const text = await fetchLichessStudy(id.study, id.chapter);
      setEntries((list) => [...list, entryFrom('Lichess', text, 'Estudio de Lichess')]);
      setUrl('');
    } catch (e) {
      setError(errMsg(e));
    }
    setFetching(false);
  }

  function split(e: Entry) {
    const parts = e.chapters.map((c) => {
      const detected = c.orientation ?? detectColor(c.text);
      return { key: newKey(), source: e.source, text: c.text, name: c.name, color: detected ?? e.color, detected, chapters: [c] };
    });
    setEntries((list) => list.flatMap((o) => (o.key === e.key ? parts : [o])));
  }

  async function create() {
    setError(null);
    if (empty) {
      setBusy('Creando…');
      try {
        onCreated([await saveRepertoire(emptyName.trim(), emptyRepertoire(emptyColor!, Chess.default()))]);
      } catch (e) {
        setError(errMsg(e));
        setBusy(null);
      }
      return;
    }
    const failed: string[] = [];
    const left: Entry[] = [];
    for (let i = 0; i < entries.length; i++) {
      setBusy(`Creando ${i + 1} de ${entries.length}…`);
      try {
        created.current.push(await saveRepertoire(entries[i].name.trim(), parsed[i]!.repertoire!));
      } catch (e) {
        failed.push(`${entries[i].name} (${errMsg(e)})`);
        left.push(entries[i]);
      }
    }
    setBusy(null);
    if (failed.length === 0) return onCreated(created.current);
    // Se quedan solo los que fallaron, para poder reintentar.
    setEntries(left);
    setError(`No se pudieron crear: ${failed.join(', ')}.${created.current.length ? ' El resto sí se ha creado.' : ''}`);
  }

  const close = () => (created.current.length ? onCreated(created.current) : onClose());
  const n = entries.length;

  return (
    <Modal
      title="Añadir repertorio"
      onClose={busy ? () => {} : close}
      footer={<>
        <button onClick={close} disabled={!!busy}>Cancelar</button>
        <button className="primary" disabled={!ready || !!busy} onClick={create}>
          {busy ?? (n > 1 ? `Crear ${n} repertorios` : 'Crear')}
        </button>
      </>}
    >
      <input ref={input} type="file" accept=".pgn,text/plain" multiple hidden onChange={async (e) => {
        if (e.target.files?.length) await loadFiles(e.target.files);
        e.target.value = '';
      }} />
      <button className="primary with-ico" style={{ justifyContent: 'center' }} disabled={!!busy} onClick={() => input.current?.click()}>
        <Icon name="upload" />{empty ? 'Importar desde PGN' : 'Añadir más archivos'}
      </button>
      <div className="study-link">
        <input placeholder="o enlace de Lichess" title="Enlace de un estudio de Lichess (público o no listado)" value={url} disabled={!!busy || fetching}
          onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && url.trim()) loadStudy(); }} />
        <button disabled={!url.trim() || !!busy || fetching} onClick={loadStudy}>{fetching ? 'Trayendo…' : 'Traer'}</button>
      </div>

      {empty ? (
        <>
          <p className="muted">O créalo vacío, para añadir líneas más adelante:</p>
          <input placeholder="Nombre del repertorio" value={emptyName} onChange={(e) => setEmptyName(e.target.value)} />
          <fieldset>
            <legend>Color del repertorio</legend>
            {(['white', 'black'] as Color[]).map((c) => (
              <label key={c}><input type="radio" name="color" checked={emptyColor === c} onChange={() => setEmptyColor(c)} /> {c === 'white' ? 'Blancas' : 'Negras'}</label>
            ))}
          </fieldset>
        </>
      ) : (
        <ul className="batch-list">
          {entries.map((e, i) => {
            const p = parsed[i];
            const ours = p?.repertoire ? ourCount(allMoves(p.repertoire)) : 0;
            const lower = e.name.trim().toLowerCase();
            const dup = taken.has(lower) || entries.some((o) => o.key !== e.key && o.name.trim().toLowerCase() === lower);
            const colors = new Set(e.chapters.map((c) => c.orientation).filter(Boolean));
            // El nombre de la apertura no depende del color: vale cualquier lectura del PGN.
            const opening = namesReady ? suggestName((p ?? parse({ ...e, color: 'white' })!).repertoire ?? emptyRepertoire('white', Chess.default())) : undefined;
            return (
              <li key={e.key} className="batch-item">
                <div className="batch-row">
                  <input aria-label={`Nombre (${e.source})`} value={e.name} disabled={!!busy}
                    onChange={(ev) => update(e.key, { name: ev.target.value })} />
                  <select aria-label={`Color de ${e.name}`} value={e.color ?? ''} disabled={!!busy}
                    onChange={(ev) => update(e.key, { color: ev.target.value as Color })}>
                    {!e.color && <option value="" disabled>Color…</option>}
                    <option value="white">Blancas</option>
                    <option value="black">Negras</option>
                  </select>
                  <button className="icon" title="Quitar de la lista" aria-label={`Quitar ${e.name}`} disabled={!!busy}
                    onClick={() => setEntries((list) => list.filter((o) => o.key !== e.key))}><Icon name="close" /></button>
                </div>
                {opening && opening.trim().toLowerCase() !== lower && (
                  <div className="batch-info">
                    <button className="link" disabled={!!busy} title="Cambiar el nombre por el de la apertura"
                      onClick={() => update(e.key, { name: opening })}>Usar «{opening}»</button>
                  </div>
                )}
                <div className="batch-info">
                  <span className="muted">{e.source}</span>
                  {!e.color && <span className="error">No se ve claro el color: elígelo.</span>}
                  {e.color && p?.repertoire && <span className="muted">{ours} jugadas tuyas{e.chapters.length > 1 && ` en ${e.chapters.length} capítulos`}</span>}
                  {e.color && !p?.repertoire?.moves.size && <span className="error">No tiene jugadas que se puedan leer</span>}
                  {e.detected && e.color && e.detected !== e.color && <span className="error">Parece de {COLOR_NAME[e.detected]}</span>}
                  {colors.size > 1 && <span className="error">Mezcla capítulos de blancas y negras</span>}
                  {p && p.errors.length > 0 && <span className="error">{p.errors.length} jugadas ilegibles, se ignorarán</span>}
                  {dup && <span className="muted">Ya hay otro con este nombre</span>}
                  {e.chapters.length > 1 && (
                    <button className="link" disabled={!!busy} onClick={() => split(e)}>Separar en {e.chapters.length} repertorios, uno por capítulo</button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {error && <p className="error">{error}</p>}
    </Modal>
  );
}
