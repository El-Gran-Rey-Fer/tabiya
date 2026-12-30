import { useTranslation } from 'react-i18next';
import { numero } from '../i18n';
import { MIN_SHARE_OPTIONS, type RepLimit, type StudyLimit } from '../lib/useStudySettings';

const DEPTHS = Array.from({ length: 30 }, (_, i) => i + 1);

const keyOf = (l: RepLimit) => (l.limit === 'depth' ? `depth:${l.maxDepth}` : l.limit === 'freq' ? `freq:${l.minSharePct}` : 'end');

/**
 * Hasta dónde se estudia cada línea, en un solo desplegable. `general`: solo en un repertorio con valor propio,
 * para volver al general (onChange con null). `branch`: en una rama se cuenta desde su primera jugada.
 */
export function LimitSelect({ value, general, branch, onChange }: {
  value: RepLimit; general?: RepLimit; branch?: boolean; onChange: (limit: RepLimit | null) => void;
}) {
  const { t } = useTranslation();
  const label = (l: RepLimit) => {
    if (l.limit === 'depth') return branch ? t('estudio.limiteRama', { count: l.maxDepth }) : t('estudio.limiteJugada', { n: l.maxDepth });
    if (l.limit === 'freq') return t('estudio.limiteFrecuente', { pct: numero(l.minSharePct) });
    return t('estudio.limiteFinal');
  };
  const depths = value.limit === 'depth' && !DEPTHS.includes(value.maxDepth) ? [...DEPTHS, value.maxDepth] : DEPTHS;
  const option = (l: RepLimit) => <option key={keyOf(l)} value={keyOf(l)}>{label(l)}</option>;
  return (
    <label className="limit-select">
      <span>{t('estudio.estudias')}</span>
      <select value={keyOf(value)} onChange={(e) => {
        if (e.target.value === 'general') return onChange(null);
        const [limit, n] = e.target.value.split(':') as [StudyLimit, string?];
        onChange({ ...value, limit, ...(limit === 'depth' ? { maxDepth: Number(n) } : limit === 'freq' ? { minSharePct: Number(n) } : {}) });
      }}>
        {general && <option value="general">{t('estudio.limiteGeneral', { limite: label(general) })}</option>}
        {option({ ...value, limit: 'end' })}
        {depths.map((maxDepth) => option({ ...value, limit: 'depth', maxDepth }))}
        <optgroup label={t('estudio.grupoFrecuente')}>
          {MIN_SHARE_OPTIONS.map((minSharePct) => option({ ...value, limit: 'freq', minSharePct }))}
        </optgroup>
      </select>
    </label>
  );
}
