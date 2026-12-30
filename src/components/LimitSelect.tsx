import { useTranslation } from 'react-i18next';
import { numero } from '../i18n';
import type { RepLimit, StudyLimit } from '../lib/useStudySettings';

/** Número escrito a mano: se aplica al salir de la casilla o con Intro, no a cada tecla. */
function NumberBox({ value, label, max, decimals, onCommit }: {
  value: number; label: string; max: number; decimals?: boolean; onCommit: (n: number) => void;
}) {
  return (
    <input key={value} type="text" inputMode={decimals ? 'decimal' : 'numeric'} aria-label={label} defaultValue={numero(value)}
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      onBlur={(e) => {
        const typed = Number(e.target.value.trim().replace(',', '.'));
        const n = Math.min(max, decimals ? typed : Math.round(typed));
        if (n > 0 && n !== value) onCommit(n);
        else e.target.value = numero(value);
      }} />
  );
}

/** Hasta dónde se estudia cada línea. `branch`: en una rama las jugadas se cuentan desde su primera. */
export function LimitSelect({ value, branch, onChange }: { value: RepLimit; branch?: boolean; onChange: (limit: RepLimit) => void }) {
  const { t } = useTranslation();
  return (
    <div className="limit-select">
      <label>
        <span>{t('estudio.estudias')}</span>
        <select value={value.limit} onChange={(e) => onChange({ ...value, limit: e.target.value as StudyLimit })}>
          <option value="end">{t('estudio.limiteFinal')}</option>
          <option value="depth">{branch ? t('estudio.limiteRama') : t('estudio.limiteJugada')}</option>
          <option value="freq">{t('estudio.limiteFrecuente')}</option>
        </select>
      </label>
      {value.limit === 'depth' && (
        <NumberBox value={value.maxDepth} label={t('estudio.profundidad')} max={99} onCommit={(maxDepth) => onChange({ ...value, maxDepth })} />
      )}
      {value.limit === 'freq' && (
        <span className="limit-share">
          <span>{t('estudio.desde')}</span>
          <NumberBox value={value.minSharePct} label={t('estudio.minimo')} max={100} decimals onCommit={(minSharePct) => onChange({ ...value, minSharePct })} />
          <span>%</span>
        </span>
      )}
      {value.limit === 'freq' && <p className="muted">{t('estudio.minimoNota')}</p>}
    </div>
  );
}
