import { useEffect, useRef, useState } from 'react';
import { Chess } from 'chessops/chess';
import { Trans, useTranslation } from 'react-i18next';
import { Modal } from './Modal';
import { Icon } from './Icon';
import { chaptersColor, detectColor, emptyRepertoire, importPgn, lichessStudyId, newMoves, newNotes, pgnChapters, shouldAddPgn, type Color, type PgnChapter, type RepMove, type Repertoire } from '../lib/repertoire';
import { fetchLichessStudy } from '../lib/gamesStore';
import { loadOpenings, suggestName } from '../lib/openings';
import { addMoves, addNotes, saveRepertoire, updateRepertoire } from '../lib/store';

const ourCount = (moves: RepMove[]) => moves.filter((m) => m.ours).length;
const allMoves = (rep: Repertoire) => [...rep.moves.values()].flat();
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface LoadedPgn {
  fileName: string;
  text: string;
  detected?: Color;
}

function PgnPicker({ loaded, onLoad }: { loaded: LoadedPgn | null; onLoad: (p: LoadedPgn) => void }) {
  const { t } = useTranslation();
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
      <button className="primary with-ico" onClick={() => input.current?.click()}><Icon name="upload" />{t('modal.importarPgn')}</button>
      {loaded && <span className="muted">{loaded.fileName}</span>}
    </div>
  );
}

/** Añade las líneas de un PGN a un repertorio que ya existe. */
export function AddPgnModal({ id, name, rep, onClose, onAdded }: {
  id: string; name: string; rep: Repertoire; onClose: () => void; onAdded: () => void;
}) {
  const { t } = useTranslation();
  const [pgn, setPgn] = useState<LoadedPgn | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const parsed = pgn ? importPgn(pgn.text, rep.color) : null;
  const fresh = parsed?.repertoire ? newMoves(rep, parsed.repertoire) : [];
  const total = parsed?.repertoire ? ourCount(allMoves(parsed.repertoire)) : 0;
  const freshOurs = ourCount(fresh);
  const freshNotes = parsed?.repertoire ? newNotes(rep, parsed.repertoire) : new Map();

  async function add() {
    setBusy(true);
    setError(null);
    try {
      if (fresh.length > 0) await addMoves(id, fresh, rep);
      if (freshNotes.size > 0) await addNotes(id, freshNotes);
      onAdded();
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={t('modal.anadirLineas.titulo', { name })}
      onClose={onClose}
      footer={<>
        <button onClick={onClose}>{t('comun.cancelar')}</button>
        <button className="primary" disabled={!shouldAddPgn(fresh.length, freshNotes.size) || busy} onClick={add}>{busy ? t('modal.anadirLineas.anadiendo') : t('comun.anadir')}</button>
      </>}
    >
      <p className="muted">{t('modal.anadirLineas.nota', { color: t(`colorMin.${rep.color}`) })}</p>
      <PgnPicker loaded={pgn} onLoad={setPgn} />
      {pgn?.detected && pgn.detected !== rep.color && (
        <p className="error">{t('modal.anadirLineas.ojoColor', { color: t(`colorMin.${pgn.detected}`) })}</p>
      )}
      {parsed && <p>{t('modal.anadirLineas.resumen', { nuevas: freshOurs, ya: total - freshOurs })}{fresh.length > freshOurs && t('modal.anadirLineas.rival', { count: fresh.length - freshOurs })}</p>}
      {parsed && parsed.errors.length > 0 && <p className="error">{t('modal.anadirLineas.ilegibles', { count: parsed.errors.length })}</p>}
      {parsed && parsed.badStart > 0 && <p className="error">{t('modal.anadirLineas.inicioAjeno')}</p>}
      {error && <p className="error">{error}</p>}
    </Modal>
  );
}

export function DeleteModal({ name, onClose, onConfirm }: { name: string; onClose: () => void; onConfirm: () => Promise<void> }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title={t('modal.borrar.titulo')}
      onClose={onClose}
      footer={<>
        <button onClick={onClose}>{t('comun.cancelar')}</button>
        <button className="danger" disabled={busy} onClick={async () => {
          setBusy(true);
          try { await onConfirm(); } catch (e) { setError(errMsg(e)); setBusy(false); }
        }}>{busy ? t('modal.borrar.borrando') : t('modal.borrar.boton')}</button>
      </>}
    >
      <p><Trans i18nKey="modal.borrar.seguro" values={{ name }} components={{ strong: <strong /> }} /></p>
      {error && <p className="error">{error}</p>}
    </Modal>
  );
}

/** Propiedades de un repertorio: nombre y color. */
export function PropertiesModal({ id, name, color, onClose, onSaved }: {
  id: string; name: string; color: Color; onClose: () => void; onSaved: (name: string, color: Color) => void;
}) {
  const { t } = useTranslation();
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
      title={t('modal.propiedades.titulo')}
      onClose={onClose}
      footer={<>
        <button onClick={onClose}>{t('comun.cancelar')}</button>
        <button className="primary" disabled={!newName.trim() || !changed || busy} onClick={save}>{busy ? t('comun.guardando') : t('comun.guardar')}</button>
      </>}
    >
      <input autoFocus placeholder={t('modal.propiedades.nombre')} value={newName} onChange={(e) => setNewName(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && newName.trim() && changed && !busy) save(); }} />
      <fieldset>
        <legend>{t('modal.propiedades.color')}</legend>
        {(['white', 'black'] as Color[]).map((c) => (
          <label key={c}><input type="radio" name="edit-color" checked={newColor === c} onChange={() => setNewColor(c)} /> {t(`color.${c}`)}</label>
        ))}
      </fieldset>
      {newColor !== color && (
        <p className="error">{t('modal.propiedades.cambioColor', { color: t(`colorMin.${newColor}`) })}</p>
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
export function AddRepertoiresModal({ existingNames, start, onClose, onCreated }: {
  existingNames: string[];
  /** Abrir directamente el selector de archivos o el campo del enlace de Lichess */
  start?: 'pgn' | 'lichess';
  onClose: () => void; onCreated: (ids: string[]) => void;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const link = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (start === 'pgn') input.current?.click();
    if (start === 'lichess') link.current?.focus();
  }, [start]);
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
    ? (!!emptyName.trim() && !!emptyColor) || !!url.trim()
    : entries.every((e, i) => e.name.trim() && e.color && parsed[i]?.repertoire?.moves.size);

  const update = (key: string, change: Partial<Entry>) =>
    setEntries((list) => list.map((e) => (e.key === key ? { ...e, ...change } : e)));

  async function loadFiles(files: FileList) {
    const loaded = await Promise.all([...files].map(async (f) => entryFrom(f.name, await f.text(), f.name.replace(/\.pgn$/i, ''))));
    setEntries((list) => [...list, ...loaded]);
  }

  const fetchingRef = useRef(false);
  async function loadStudy(link = url) {
    const id = lichessStudyId(link);
    if (!id) return setError(t('modal.nuevo.enlaceMalo'));
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    setFetching(true);
    setError(null);
    try {
      // Siempre el estudio entero: el enlace que se copia de Lichess suele llevar el capítulo
      // que estabas viendo (a menudo la introducción). Luego se puede separar por capítulos.
      const text = await fetchLichessStudy(id.study);
      const entry = entryFrom('Lichess', text, t('modal.nuevo.estudioLichess'));
      // Si ya habías escrito nombre o color abajo, se respetan.
      if (entries.length === 0 && emptyName.trim()) entry.name = emptyName.trim();
      if (entries.length === 0 && emptyColor) entry.color = emptyColor;
      setEntries((list) => [...list, entry]);
      setUrl('');
    } catch (e) {
      setError(errMsg(e));
    }
    fetchingRef.current = false;
    setFetching(false);
  }

  // En el móvil, mantener pulsado el campo para pegar a veces no sale: el botón lee el portapapeles.
  const canPaste = typeof navigator !== 'undefined' && !!navigator.clipboard?.readText;
  async function pasteLink() {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) return setError(t('modal.nuevo.portapapelesVacio'));
      setUrl(text);
      await loadStudy(text);
    } catch {
      setError(t('modal.nuevo.sinPortapapeles'));
      link.current?.focus();
    }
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
    // Con un enlace pegado y sin traer, "Crear" no hace un repertorio vacío: primero trae el estudio.
    if (empty && url.trim()) return loadStudy();
    if (empty) {
      setBusy(t('modal.nuevo.creando'));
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
      setBusy(t('modal.nuevo.creandoN', { i: i + 1, n: entries.length }));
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
    setError(t('modal.nuevo.fallaron', { list: failed.join(', ') }) + (created.current.length ? t('modal.nuevo.restoCreado') : ''));
  }

  const close = () => (created.current.length ? onCreated(created.current) : onClose());
  const n = entries.length;

  return (
    <Modal
      title={t('modal.nuevo.titulo')}
      onClose={busy ? () => {} : close}
      footer={<>
        <button onClick={close} disabled={!!busy}>{t('comun.cancelar')}</button>
        <button className="primary" disabled={!ready || !!busy} onClick={create}>
          {busy ?? (n > 1 ? t('modal.nuevo.crearN', { count: n }) : t('comun.crear'))}
        </button>
      </>}
    >
      <input ref={input} type="file" accept=".pgn,text/plain" multiple hidden onChange={async (e) => {
        if (e.target.files?.length) await loadFiles(e.target.files);
        e.target.value = '';
      }} />
      <button className="primary with-ico" style={{ justifyContent: 'center' }} disabled={!!busy} onClick={() => input.current?.click()}>
        <Icon name="upload" />{empty ? t('modal.importarPgn') : t('modal.nuevo.masArchivos')}
      </button>
      <div className="study-link">
        <input ref={link} type="url" inputMode="url" autoCapitalize="off" autoCorrect="off" placeholder={t('modal.nuevo.enlace')} title={t('modal.nuevo.enlaceTitulo')} value={url} disabled={!!busy || fetching}
          onChange={(e) => { setUrl(e.target.value); if (lichessStudyId(e.target.value)) loadStudy(e.target.value); }} onKeyDown={(e) => { if (e.key === 'Enter' && url.trim()) loadStudy(); }} />
        {/* El estudio se trae solo al pegar el enlace: no hace falta botón "Traer". */}
        {fetching
          ? <span className="muted">{t('modal.nuevo.trayendo')}</span>
          : canPaste && !url.trim() && <button disabled={!!busy} onClick={pasteLink}>{t('modal.nuevo.pegar')}</button>}
      </div>

      {empty ? (
        <>
          <p className="muted">{t('modal.nuevo.vacio')}</p>
          <input placeholder={t('modal.propiedades.nombre')} value={emptyName} onChange={(e) => setEmptyName(e.target.value)} />
          <fieldset>
            <legend>{t('modal.propiedades.color')}</legend>
            {(['white', 'black'] as Color[]).map((c) => (
              <label key={c}><input type="radio" name="color" checked={emptyColor === c} onChange={() => setEmptyColor(c)} /> {t(`color.${c}`)}</label>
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
                  <input aria-label={t('modal.nuevo.nombreDe', { source: e.source })} value={e.name} disabled={!!busy}
                    onChange={(ev) => update(e.key, { name: ev.target.value })} />
                  <select aria-label={t('modal.nuevo.colorDe', { name: e.name })} value={e.color ?? ''} disabled={!!busy}
                    onChange={(ev) => update(e.key, { color: ev.target.value as Color })}>
                    {!e.color && <option value="" disabled>{t('modal.nuevo.colorPlaceholder')}</option>}
                    <option value="white">{t('color.white')}</option>
                    <option value="black">{t('color.black')}</option>
                  </select>
                  <button className="icon" title={t('modal.nuevo.quitar')} aria-label={t('modal.nuevo.quitarDe', { name: e.name })} disabled={!!busy}
                    onClick={() => setEntries((list) => list.filter((o) => o.key !== e.key))}><Icon name="close" /></button>
                </div>
                {opening && opening.trim().toLowerCase() !== lower && (
                  <div className="batch-info">
                    <button className="link" disabled={!!busy} title={t('modal.nuevo.usarAperturaTitulo')}
                      onClick={() => update(e.key, { name: opening })}>{t('modal.nuevo.usarApertura', { opening })}</button>
                  </div>
                )}
                <div className="batch-info">
                  <span className="muted">{e.source}</span>
                  {!e.color && <span className="error">{t('modal.nuevo.colorDudoso')}</span>}
                  {e.color && p?.repertoire && <span className="muted">{t('modal.nuevo.tuyas', { count: ours })}{e.chapters.length > 1 && t('modal.nuevo.enCapitulos', { count: e.chapters.length })}</span>}
                  {e.color && !p?.repertoire?.moves.size && !p?.badStart && <span className="error">{t('modal.nuevo.sinJugadas')}</span>}
                  {p && p.badStart > 0 && <span className="error">{t('modal.nuevo.inicioAjeno')}</span>}
                  {e.detected && e.color && e.detected !== e.color && <span className="error">{t('modal.nuevo.pareceDe', { color: t(`colorMin.${e.detected}`) })}</span>}
                  {colors.size > 1 && <span className="error">{t('modal.nuevo.mezcla')}</span>}
                  {p && p.errors.length > 0 && <span className="error">{t('modal.nuevo.ilegibles', { count: p.errors.length })}</span>}
                  {dup && <span className="muted">{t('modal.nuevo.repetido')}</span>}
                  {e.chapters.length > 1 && (
                    <button className="link" disabled={!!busy} onClick={() => split(e)}>{t('modal.nuevo.separar', { count: e.chapters.length })}</button>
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
