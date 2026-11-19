import { useCallback, useEffect, useState } from 'react';
import { NEEDS_ONLINE, useOnline } from '../lib/useOnline';
import { AddRepertoiresModal, DeleteModal, PropertiesModal } from './RepertoireModals';
import type { Color } from '../lib/repertoire';
import { downloadPgn } from '../lib/pgnExport';
import { Icon } from './Icon';
import { type Progress, deleteRepertoire, listRepertoires, loadProgress, loadRepertoire, type RepertoireSummary } from '../lib/store';

const COLOR_LABEL: Record<Color, string> = { white: 'Blancas', black: 'Negras' };

/** Lista de "Mis repertorios" y botón para añadir uno nuevo. */
export function Library({ onOpen }: { onOpen: (id: string, mode?: 'study' | 'stats') => void }) {
  const [items, setItems] = useState<RepertoireSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const online = useOnline();
  const offlineTitle = online ? undefined : NEEDS_ONLINE;
  const [editing, setEditing] = useState<RepertoireSummary | null>(null);
  const [deleting, setDeleting] = useState<RepertoireSummary | null>(null);

  const [progress, setProgress] = useState<Map<string, Progress>>(new Map());
  const refresh = useCallback(() => {
    listRepertoires().then(setItems).catch((e) => setError(e.message));
    loadProgress().then(setProgress).catch(() => {}); // si falla, la lista se ve igual sin el progreso
  }, []);
  useEffect(refresh, [refresh]);

  return (
    <section className="library">
      <div className="library-head">
        <h2>Mis repertorios</h2>
        <button className="primary with-ico" disabled={!online} title={offlineTitle} onClick={() => setAdding(true)}><Icon name="plus" />Añadir repertorio</button>
      </div>
      {items === null && !error && <p className="muted">Cargando…</p>}
      {items?.length === 0 && <p className="muted">Todavía no tienes repertorios. Pulsa "Añadir repertorio" para crear el primero.</p>}
      {items && items.length > 0 && (
        <ul className="rep-list">
          {items.map((r) => (
            <li key={r.id} className="rep-row">
              <button className="rep-item" onClick={() => onOpen(r.id)}>
                <span className={`badge ${r.color}`}>{COLOR_LABEL[r.color]}</span>
                <span className="rep-main">
                  <span className="rep-name">{r.name}</span>
                  <RepProgress p={progress.get(r.id)} total={r.moveCount} />
                </span>
                {(progress.get(r.id)?.due ?? 0) > 0 && <span className="due-badge" title="Posiciones que tocan repasar ya">{progress.get(r.id)!.due} por repasar</span>}
                <span className="muted">{r.moveCount} jugadas</span>
              </button>
              <button className="icon" title="Estudiar" aria-label={`Estudiar ${r.name}`} disabled={r.moveCount === 0} onClick={() => onOpen(r.id, 'study')}><Icon name="play" /></button>
              <button className="icon" title="Estadísticas" aria-label={`Estadísticas de ${r.name}`} onClick={() => onOpen(r.id, 'stats')}><Icon name="chart" /></button>
              <button className="icon" title="Exportar a PGN" aria-label={`Exportar ${r.name} a PGN`} disabled={r.moveCount === 0}
                onClick={() => loadRepertoire(r.id).then(({ name, repertoire }) => downloadPgn(repertoire, name)).catch((e) => setError(e.message))}><Icon name="download" /></button>
              <button className="icon" title={offlineTitle ?? 'Propiedades'} disabled={!online} aria-label={`Propiedades de ${r.name}`} onClick={() => setEditing(r)}><Icon name="gear" /></button>
              <button className="icon danger" title={offlineTitle ?? 'Eliminar'} disabled={!online} aria-label={`Eliminar ${r.name}`} onClick={() => setDeleting(r)}><Icon name="trash" /></button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="error">{error}</p>}
      {adding && (
        <AddRepertoiresModal existingNames={items?.map((r) => r.name) ?? []}
          onClose={() => setAdding(false)}
          onCreated={(ids) => { setAdding(false); if (ids.length === 1) onOpen(ids[0]); else refresh(); }} />
      )}
      {editing && (
        <PropertiesModal id={editing.id} name={editing.name} color={editing.color}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />
      )}
      {deleting && (
        <DeleteModal name={deleting.name} onClose={() => setDeleting(null)}
          onConfirm={async () => { await deleteRepertoire(deleting.id); setDeleting(null); refresh(); }} />
      )}
    </section>
  );
}

/** "180 aprendidas · 45 aprendiendo · 120 sin ver" (aproximado: ver loadProgress). */
function RepProgress({ p, total }: { p: Progress | undefined; total: number }) {
  if (!total) return null;
  const learned = p?.learned ?? 0, learning = p?.learning ?? 0;
  const unseen = Math.max(0, total - learned - learning);
  const pct = (n: number) => `${(100 * n) / Math.max(total, learned + learning)}%`;
  return (
    <>
      <span className="rep-bar" aria-hidden="true">
        <span className="learned" style={{ width: pct(learned) }} />
        <span className="learning" style={{ width: pct(learning) }} />
      </span>
      <span className="rep-progress" title="Posiciones donde te toca mover (aproximado)">
        {learned} {learned === 1 ? 'aprendida' : 'aprendidas'} · {learning} aprendiendo · {unseen} sin ver
      </span>
    </>
  );
}
