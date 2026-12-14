import { useTranslation } from 'react-i18next';

/**
 * Cadena de ramas hasta la posición actual (solo lectura). Con nombre propio se ve en negrita y dice dónde empieza;
 * si solo hereda, en pequeño. El nombre se pone desde el menú de jugadas del árbol.
 */
export function BranchName({ own, chain, startLabel }: {
  own: string | undefined;
  /** Nombres de las ramas del camino, de la raíz a aquí (la actual incluida) */
  chain: string[];
  /** Jugada donde empieza la rama (p. ej. "4.Cg5") */
  startLabel: string | undefined;
}) {
  const { t } = useTranslation();
  if (chain.length === 0) return null;
  const label = t('rama.rama', { name: chain.join(' > ') });
  if (own) {
    return (
      <div className="branch-name">
        <p className="branch-name-text"><strong>{label}</strong></p>
        {startLabel && <p className="muted small">{t('rama.empieza', { jugada: startLabel })}</p>}
      </div>
    );
  }
  return (
    <div className="branch-name">
      <p className="muted small branch-name-text">{label}</p>
    </div>
  );
}
