import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { Study } from './Study';
import { CARDS_WAIT_MS, loadRepertoire, saveNote } from '../lib/store';
import type { Repertoire } from '../lib/repertoire';
import type { PracticeItem, PracticeMode } from './Today';

/**
 * Practicar varios repertorios seguidos: se repasa uno y, cuando ya no queda
 * nada de lo pedido en él, se pasa al siguiente.
 */
export function Practice({ mode, queue, onExit, onLearnNew }: {
  mode: PracticeMode; queue: PracticeItem[]; onExit: () => void;
  /** Al acabar lo que toca, ofrecer aprender nuevas (si hay) */
  onLearnNew?: () => void;
}) {
  const { t } = useTranslation();
  const [i, setI] = useState(0);
  const [rep, setRep] = useState<{ id: string; repertoire: Repertoire } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const item = queue[i];

  useEffect(() => {
    if (!item) return;
    setRep(null);
    loadRepertoire(item.id, { waitMs: CARDS_WAIT_MS })
      .then(({ repertoire }) => setRep({ id: item.id, repertoire }))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [item]);

  const title = mode === 'due' ? t('practica.practicarTodo') : t('practica.aprenderNuevas');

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
          title={queue.length > 1 ? t('practica.deN', { title, i: i + 1, n: queue.length }) : title} subtitle={item.name}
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
