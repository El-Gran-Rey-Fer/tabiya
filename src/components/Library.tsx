import { useTranslation } from 'react-i18next';
import i18n from '../i18n';
import { useCallback, useEffect, useState } from 'react';
import { needsOnline, useOnline } from '../lib/useOnline';
import { AddRepertoiresModal, DeleteModal, PropertiesModal } from './RepertoireModals';

import { downloadPgn } from '../lib/pgnExport';
import { Icon } from './Icon';
import type { PracticeItem, PracticeMode } from './Today';
import { type Progress, deleteRepertoire, listRepertoires, loadProgress, loadRepertoire, type RepertoireSummary } from '../lib/store';


const unseenOf = (r: RepertoireSummary, p?: Progress) => Math.max(0, r.moveCount - (p?.learned ?? 0) - (p?.learning ?? 0));

/** Lista de "Mis repertorios" y botón para añadir uno nuevo. */
export function Library({ onOpen, onPractice, onHome }: {
  onHome: () => void;
  onOpen: (id: string, mode?: 'study' | 'stats') => void;
  onPractice: (mode: PracticeMode, queue: PracticeItem[], newQueue?: PracticeItem[]) => void;
}) {
  const { t } = useTranslation();
  const [items, setItems] = useState<RepertoireSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const online = useOnline();
  const offlineTitle = online ? undefined : needsOnline();
  const [editing, setEditing] = useState<RepertoireSummary | null>(null);
  const [deleting, setDeleting] = useState<RepertoireSummary | null>(null);

  const [progress, setProgress] = useState<Map<string, Progress>>(new Map());
  const refresh = useCallback(() => {
    // Con copia en el móvil se enseña al instante y lo nuevo entra por detrás.
    listRepertoires({ onFresh: setItems }).then(setItems).catch((e) => setError(e.message));
    loadProgress({ onFresh: setProgress }).then(setProgress).catch(() => {}); // si falla, la lista se ve igual sin el progreso
  }, []);
  useEffect(refresh, [refresh]);

  // Repasar o aprender de todos los repertorios a la vez.
  const queue = (list: RepertoireSummary[]) => list.map((r) => ({ id: r.id, name: r.name }));
  const withDue = (items ?? []).filter((r) => (progress.get(r.id)?.due ?? 0) > 0).sort((a, b) => progress.get(b.id)!.due - progress.get(a.id)!.due);
  const withNew = (items ?? []).filter((r) => unseenOf(r, progress.get(r.id)) > 0);
  const totalDue = withDue.reduce((n, r) => n + progress.get(r.id)!.due, 0);

  return (
    <section className="library">
      <div className="library-head">
        <h2>{t('biblioteca.titulo')}</h2>
        <button className="primary with-ico" disabled={!online} title={offlineTitle} onClick={() => setAdding(true)}><Icon name="plus" /><span className="long">{t('biblioteca.anadir')}</span><span className="short">{t('biblioteca.anadirCorto')}</span></button>
      </div>
      {items === null && !error && <p className="muted">{t('comun.cargando')}</p>}
      {items && items.length > 0 && (
        <div className="library-practice">
          <button className="primary with-ico" disabled={totalDue === 0} onClick={() => onPractice('due', queue(withDue), queue(withNew))}>
            <Icon name="play" />{t('biblioteca.repasarTodo')}{totalDue > 0 && <span className="muted"> · {totalDue}</span>}
          </button>
          <button disabled={withNew.length === 0} onClick={() => onPractice('new', queue(withNew))}>{t('hoy.aprenderNuevas')}</button>
        </div>
      )}
      {items?.length === 0 && <p className="muted">{t('biblioteca.vacia')} <button className="link" onClick={onHome}>{t('biblioteca.irInicio')}</button></p>}
      {items && items.length > 0 && (
        <div className="rep-columns">
          {(['white', 'black'] as const).map((color) => {
            const list = items.filter((r) => r.color === color).sort((x, y) => x.name.localeCompare(y.name, i18n.language, { sensitivity: 'base' }));
            if (!list.length) return null;
            return (
              <section key={color} className={`rep-col ${color}`}>
                <h3>{t(`color.${color}`)} <span className="muted">· {list.length}</span></h3>
                <ul className="rep-list">
                  {list.map((r) => (
                    <li key={r.id} className="rep-row">
                      <button className="rep-item" onClick={() => onOpen(r.id)}>
                        <span className="rep-main">
                          <span className="rep-title">
                            <span className="rep-name">{r.name}</span>
                            {(progress.get(r.id)?.due ?? 0) > 0 && <span className="due-badge" title={t('progreso.porRepasarTitulo')}>{t('progreso.porRepasar', { count: progress.get(r.id)!.due })}</span>}
                          </span>
                          <RepProgress p={progress.get(r.id)} total={r.moveCount} />
                        </span>
                      </button>
                      <div className="rep-actions">
                        <button className="icon" title={t('biblioteca.estudiar')} aria-label={t('biblioteca.estudiarDe', { name: r.name })} disabled={r.moveCount === 0} onClick={() => onOpen(r.id, 'study')}><Icon name="play" /></button>
                        <button className="icon" title={t('biblioteca.estadisticas')} aria-label={t('biblioteca.estadisticasDe', { name: r.name })} onClick={() => onOpen(r.id, 'stats')}><Icon name="chart" /></button>
                        <button className="icon" title={t('biblioteca.exportar')} aria-label={t('biblioteca.exportarDe', { name: r.name })} disabled={r.moveCount === 0}
                          onClick={() => loadRepertoire(r.id).then(({ name, repertoire }) => downloadPgn(repertoire, name)).catch((e) => setError(e.message))}><Icon name="download" /></button>
                        <button className="icon" title={offlineTitle ?? t('biblioteca.propiedades')} disabled={!online} aria-label={t('biblioteca.propiedadesDe', { name: r.name })} onClick={() => setEditing(r)}><Icon name="gear" /></button>
                        <button className="icon danger" title={offlineTitle ?? t('biblioteca.eliminar')} disabled={!online} aria-label={t('biblioteca.eliminarDe', { name: r.name })} onClick={() => setDeleting(r)}><Icon name="trash" /></button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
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
  const { t } = useTranslation();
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
      <span className="rep-progress" title={t('progreso.titulo')}>
        {t('progreso.resumen', { aprendidas: t('progreso.aprendidas', { count: learned }), learning, unseen })}
      </span>
    </>
  );
}
