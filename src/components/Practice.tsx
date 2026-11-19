import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { Study } from './Study';
import { loadRepertoire } from '../lib/store';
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
  const [i, setI] = useState(0);
  const [rep, setRep] = useState<{ id: string; repertoire: Repertoire } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const item = queue[i];

  useEffect(() => {
    if (!item) return;
    setRep(null);
    loadRepertoire(item.id)
      .then(({ repertoire }) => setRep({ id: item.id, repertoire }))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [item]);

  const title = mode === 'due' ? 'Practicar todo' : 'Aprender nuevas';

  if (!item)
    return (
      <div className="practice-done">
        <Icon name="check" size={40} />
        <h2>{mode === 'due' ? 'Lo tienes todo al día' : 'No quedan jugadas nuevas'}</h2>
        <p className="muted">{mode === 'due' ? 'Has repasado todo lo que tocaba hoy en tus repertorios.' : 'Has visto todas las posiciones nuevas hasta la profundidad elegida.'}</p>
        <div className="practice-done-actions">
          {mode === 'due' && onLearnNew && <button onClick={onLearnNew}>Aprender nuevas</button>}
          <button className="primary" onClick={onExit}>Volver a Hoy</button>
        </div>
      </div>
    );

  return (
    <>
      <div className="rep-header">
        <button className="with-ico" onClick={onExit}><Icon name="back" />Hoy</button>
        <h2>{title}</h2>
        <span className="muted">{item.name}{queue.length > 1 && ` · repertorio ${i + 1} de ${queue.length}`}</span>
      </div>
      {error && <p className="error">{error}</p>}
      {!rep && !error && <p className="muted">Cargando…</p>}
      {rep && rep.id === item.id && (
        <Study key={item.id} repertoireId={item.id} rep={rep.repertoire} only={mode}
          onFinished={() => setI((n) => n + 1)} onExit={onExit} />
      )}
    </>
  );
}
