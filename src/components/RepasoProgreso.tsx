import { useTranslation } from 'react-i18next';
import type { ReviewProgress } from '../lib/gamesStore';

/** Porcentaje de partidas ya aplicadas al repaso (0 a 100). Sin total no hay porcentaje. */
export function porcentajeRepaso(total: number | null, pending: number | null): number | null {
  if (!total || pending === null) return null;
  return Math.min(100, Math.max(0, Math.round(((total - pending) / total) * 100)));
}

/** Qué muestra la pastilla del menú: mientras el reprocesado corre (y no está al 100 %), su porcentaje. */
export function pastillaRepaso(online: boolean, pending: number, review: Pick<ReviewProgress, 'total' | 'pending' | 'running'>) {
  const pct = porcentajeRepaso(review.total, review.pending);
  const enMarcha = review.running && pct !== null && pct < 100;
  return { visible: !online || pending > 0 || enMarcha, enMarcha, pct: enMarcha ? pct : null };
}

/** Progreso del reprocesado de partidas como repaso: porcentaje con barra fina, o "Al día" al terminar. */
export function RepasoProgreso({ review, enEstadisticas = false }: { review: ReviewProgress; enEstadisticas?: boolean }) {
  const { t } = useTranslation();
  const pct = porcentajeRepaso(review.total, review.pending);
  if (pct === null) return null;
  // En Estadísticas solo se ve mientras corre, y desaparece al llegar al 100 %.
  if (enEstadisticas && (!review.running || review.pending === 0)) return null;
  if (review.pending === 0) return <p className="muted repaso-progreso" role="status">{t('ajustes.repasoAlDia')}</p>;
  return (
    <div className="repaso-progreso">
      <p className="muted" role="status">{enEstadisticas ? t('estadisticas.revisadas', { n: pct }) : t('ajustes.repasoProgreso', { n: pct })}</p>
      <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="repaso-barra">
        <div style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
