import { useTranslation } from 'react-i18next';
import type { BranchCounts } from '../lib/branchCounts';

/** Cuántas jugadas tuyas de la rama están estudiadas y cuántas han salido en tus partidas. */
export function BranchCounter({ counts, showGames }: { counts: BranchCounts; showGames: boolean }) {
  const { t } = useTranslation();
  const study = t('rama.contadorEstudio', { estudio: counts.studied, total: counts.total });
  const text = showGames ? `${study}, ${t('rama.contadorPartidas', { partidas: counts.played, total: counts.total })}` : study;
  return <p className="muted small branch-counter">{text}</p>;
}
