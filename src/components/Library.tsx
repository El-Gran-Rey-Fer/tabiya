import { useCallback, useEffect, useState } from 'react';
import { importPgn, type Color } from '../lib/repertoire';
import { listRepertoires, saveRepertoire, type RepertoireSummary } from '../lib/store';

const COLOR_LABEL: Record<Color, string> = { white: 'Blancas', black: 'Negras' };

/** Lista de "Mis repertorios" e importación de un PGN nuevo. */
export function Library({ onOpen }: { onOpen: (id: string) => void }) {
  const [items, setItems] = useState<RepertoireSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState<Color>('white');
  const [saving, setSaving] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);

  const refresh = useCallback(() => {
    listRepertoires().then(setItems).catch((e) => setError(e.message));
  }, []);
  useEffect(refresh, [refresh]);

  async function save() {
    if (!file) return;
    setSaving(true);
    setError(null);
    setWarning(null);
    try {
      const { repertoire, errors } = importPgn(await file.text(), color);
      if (!repertoire || repertoire.moves.size === 0) throw new Error('El PGN no tiene jugadas que se puedan leer');
      if (errors.length) setWarning(`${errors.length} jugadas no se pudieron leer y se han ignorado`);
      const id = await saveRepertoire(name.trim() || file.name.replace(/\.pgn$/i, ''), repertoire);
      setFile(null);
      setName('');
      refresh();
      if (!errors.length) onOpen(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="library">
      <h2>Mis repertorios</h2>
      {items === null && !error && <p className="muted">Cargando…</p>}
      {items?.length === 0 && <p className="muted">Todavía no tienes repertorios. Importa tu primer PGN abajo.</p>}
      {items && items.length > 0 && (
        <ul className="rep-list">
          {items.map((r) => (
            <li key={r.id}>
              <button className="rep-item" onClick={() => onOpen(r.id)}>
                <span className={`badge ${r.color}`}>{COLOR_LABEL[r.color]}</span>
                <span className="rep-name">{r.name}</span>
                <span className="muted">{r.moveCount} jugadas</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <h3>Importar un PGN</h3>
      <div className="import">
        <input type="file" accept=".pgn,text/plain" onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          setFile(f);
          if (f && !name) setName(f.name.replace(/\.pgn$/i, ''));
        }} />
        <select value={color} onChange={(e) => setColor(e.target.value as Color)}>
          <option value="white">Juego con blancas</option>
          <option value="black">Juego con negras</option>
        </select>
        <input placeholder="Nombre" value={name} onChange={(e) => setName(e.target.value)} />
        <button disabled={!file || saving} onClick={save}>{saving ? 'Guardando…' : 'Guardar'}</button>
      </div>
      {warning && <p className="error">{warning}</p>}
      {error && <p className="error">{error}</p>}
    </section>
  );
}
