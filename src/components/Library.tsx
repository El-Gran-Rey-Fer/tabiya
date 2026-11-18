import { useCallback, useEffect, useState } from 'react';
import { NewRepertoireModal } from './RepertoireModals';
import type { Color } from '../lib/repertoire';
import { listRepertoires, type RepertoireSummary } from '../lib/store';

const COLOR_LABEL: Record<Color, string> = { white: 'Blancas', black: 'Negras' };

/** Lista de "Mis repertorios" y botón para añadir uno nuevo. */
export function Library({ onOpen }: { onOpen: (id: string) => void }) {
  const [items, setItems] = useState<RepertoireSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const refresh = useCallback(() => {
    listRepertoires().then(setItems).catch((e) => setError(e.message));
  }, []);
  useEffect(refresh, [refresh]);

  return (
    <section className="library">
      <div className="library-head">
        <h2>Mis repertorios</h2>
        <button className="primary" onClick={() => setAdding(true)}>+ Añadir repertorio</button>
      </div>
      {items === null && !error && <p className="muted">Cargando…</p>}
      {items?.length === 0 && <p className="muted">Todavía no tienes repertorios. Pulsa "Añadir repertorio" para crear el primero.</p>}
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
      {error && <p className="error">{error}</p>}
      {adding && (
        <NewRepertoireModal
          onClose={() => setAdding(false)}
          onCreated={(id) => { setAdding(false); onOpen(id); }}
        />
      )}
    </section>
  );
}
