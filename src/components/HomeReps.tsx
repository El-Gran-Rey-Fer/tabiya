import { useTranslation } from 'react-i18next';
import { Lado, Tablero } from './estx/Reps';
import { repKeys } from '../lib/estadisticasApi';
import { INITIAL_EPD } from '../lib/repertoire';
import { useLoad } from '../lib/useLoad';
import type { Progress, RepertoireSummary } from '../lib/store';

const due = (p?: Progress) => p?.due ?? 0;
const unseen = (r: RepertoireSummary, p?: Progress) => Math.max(0, r.moveCount - (p?.learned ?? 0) - (p?.learning ?? 0));

/** Los 3 con más por repasar; a igualdad, más por aprender y el último estudiado. */
export function conMasPorRepasar(reps: RepertoireSummary[], progress: Map<string, Progress>): RepertoireSummary[] {
  return [...reps].sort((a, b) => {
    const [x, y] = [progress.get(a.id), progress.get(b.id)];
    return due(y) - due(x) || unseen(b, y) - unseen(a, x) || (y?.studiedAt ?? '').localeCompare(x?.studiedAt ?? '') || a.name.localeCompare(b.name, 'es');
  }).slice(0, 3);
}

/** Lo que enseña el Inicio cuando no hay ningún fallo que arreglar: nunca se queda solo la tarjeta de hoy. */
export function HomeReps({ reps, progress, onPick, onSeeAll }: {
  reps: RepertoireSummary[];
  progress: Map<string, Progress>;
  /** Repasar lo que toca, aprender lo nuevo o, si no queda nada, abrirlo */
  onPick: (rep: RepertoireSummary, what: 'due' | 'new' | 'open') => void;
  onSeeAll: () => void;
}) {
  const { t } = useTranslation();
  // La posición del tablero; si no se puede saber, la inicial.
  const keys = useLoad('est-claves', repKeys);
  return (
    <section className="today-section">
      <div className="today-head">
        <h2>{t('hoy.tusRepertorios')}</h2>
        <button className="link" onClick={onSeeAll}>{t('errores_inicio.verTodos')}</button>
      </div>
      <div className="estx">
        <div className="fichas">
          {conMasPorRepasar(reps, progress).map((r) => {
            const d = due(progress.get(r.id));
            const n = unseen(r, progress.get(r.id));
            return (
              <button key={r.id} type="button" className="card ficha" onClick={() => onPick(r, d ? 'due' : n ? 'new' : 'open')}>
                <Tablero epd={keys.loading ? '' : keys.data?.[r.id] ?? INITIAL_EPD} color={r.color} />
                <span className="datos">
                  <span className="nombre">{r.name}</span>
                  <Lado color={r.color} />
                  <span className="muted small">{d ? t('hoy.repPorRepasar', { count: d }) : n ? t('hoy.repNuevas', { count: n }) : t('hoy.repAlDia')}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
