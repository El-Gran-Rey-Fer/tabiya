import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { Study } from './Study';
import { CARDS_WAIT_MS, listRepertoires, loadRepertoire, saveNote } from '../lib/store';
import type { Repertoire } from '../lib/repertoire';
import type { PracticeItem, PracticeMode } from './Today';
import { loadSession, sessionQueue, SESSION_SIZE } from '../lib/sesion';

/**
 * Practicar varios repertorios seguidos: se repasa uno y, cuando ya no queda
 * nada de lo pedido en él, se pasa al siguiente.
 */
export function Practice({ mode, queue, onExit, onLearnNew, onMore }: {
  mode: PracticeMode; queue: PracticeItem[]; onExit: () => void;
  /** Al acabar la sesión de hoy, otra tanda */
  onMore?: (queue: PracticeItem[]) => void;
  /** Al acabar lo que toca, ofrecer aprender nuevas (si hay) */
  onLearnNew?: () => void;
}) {
  const { t } = useTranslation();
  const [i, setI] = useState(0);
  const [rep, setRep] = useState<{ id: string; repertoire: Repertoire } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const item = queue[i];
  // Sesión de hoy: cada repertorio trae sus posiciones, y el avance es el de toda la sesión.
  const total = queue.reduce((n, q) => n + (q.ask?.length ?? 0), 0);
  const [answered, setAnswered] = useState(0);
  const [next, setNext] = useState<PracticeItem[]>([]);
  const finished = !item && total > 0;
  useEffect(() => {
    if (!finished) return;
    let live = true;
    Promise.all([loadSession(), listRepertoires()])
      .then(([s, reps]) => { if (live) setNext(sessionQueue(s.items.slice(0, SESSION_SIZE), new Map(reps.map((r) => [r.id, r.name])))); })
      .catch(() => undefined); // sin conexión: solo se puede volver
    return () => { live = false; };
  }, [finished]);

  useEffect(() => {
    if (!item) return;
    setRep(null);
    loadRepertoire(item.id, { waitMs: CARDS_WAIT_MS })
      .then(({ repertoire }) => setRep({ id: item.id, repertoire }))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [item]);

  const title = total > 0 ? t('practica.sesion') : mode === 'due' ? t('practica.practicarTodo') : t('practica.aprenderNuevas');

  if (finished) {
    const more = next.reduce((n, q) => n + (q.ask?.length ?? 0), 0);
    return (
      <div className="practice-done">
        <Icon name="check" size={40} />
        <h2>{t('hoy.hecho')}</h2>
        <div className="practice-done-actions">
          {more > 0 && onMore && <button onClick={() => onMore(next)}>{t('hoy.otras', { count: more })}</button>}
          <button className="primary" onClick={onExit}>{t('practica.volverInicio')}</button>
        </div>
      </div>
    );
  }

  if (!item)
    return (
      <div className="practice-done">
        <Icon name="check" size={40} />
        <h2>{mode === 'due' ? t('practica.alDia') : t('practica.sinNuevas')}</h2>
        <p className="muted">{mode === 'due' ? t('practica.alDiaNota') : t('practica.sinNuevasNota')}</p>
        <div className="practice-done-actions">
          {mode === 'due' && onLearnNew && <button onClick={onLearnNew}>{t('practica.aprenderNuevas')}</button>}
          <button className="primary" onClick={onExit}>{t('practica.volverHoy')}</button>
        </div>
      </div>
    );

  return (
    <>
      {error && <p className="error">{error}</p>}
      {!rep && !error && <p className="muted">{t('comun.cargando')}</p>}
      {rep && rep.id === item.id && (
        <Study key={item.id} repertoireId={item.id} rep={rep.repertoire} only={mode}
          ask={item.ask} progress={total > 0 ? { done: answered, total } : undefined} onAnswered={() => setAnswered((n) => n + 1)}
          title={total === 0 && queue.length > 1 ? t('practica.deN', { title, i: i + 1, n: queue.length }) : title} subtitle={item.name}
          onFinished={() => setI((n) => n + 1)} onExit={onExit}
          onSaveNote={async (epd, note) => {
            await saveNote(item.id, epd, note);
            // Recarga sin vaciar `rep`: la sesión de estudio sigue donde estaba.
            const { repertoire } = await loadRepertoire(item.id, { waitMs: Infinity });
            setRep({ id: item.id, repertoire });
          }} />
      )}
    </>
  );
}
