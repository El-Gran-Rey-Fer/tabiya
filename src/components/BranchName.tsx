import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Cadena de ramas hasta la posición actual. Con nombre propio se ve en negrita (y se puede cambiar o quitar);
 * si solo hereda, en pequeño. El nombre es de toda la rama; `startLabel` dice dónde empieza.
 */
export function BranchName({ own, chain, startLabel, canEdit, hideButton, resetKey, onSave }: {
  own: string | undefined;
  /** Nombres de las ramas del camino, de la raíz a aquí (la actual incluida) */
  chain: string[];
  /** Jugada donde empieza la rama (p. ej. "4.Cg5"); sin ella (raíz) no se puede nombrar */
  startLabel: string | undefined;
  canEdit: boolean;
  /** Sin botones (p. ej. mientras se introducen jugadas) */
  hideButton?: boolean;
  /** Al cambiar (otra posición) se cancela la edición */
  resetKey: string;
  onSave: (name: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setEditing(false); setError(null); }, [resetKey, hideButton]);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await onSave(text);
      setEditing(false);
    } catch (e) {
      setError(t('rama.error', { error: e instanceof Error ? e.message : String(e) }));
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <div className="branch-name">
        <input aria-label={t('rama.campo')} value={text} maxLength={80} disabled={saving} autoFocus
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void save(); }} />
        <div className="note-actions">
          <button className="primary" disabled={saving} onClick={() => void save()}>{saving ? t('comun.guardando') : t('comun.guardar')}</button>
          <button disabled={saving} onClick={() => { setEditing(false); setError(null); }}>{t('comun.cancelar')}</button>
        </div>
        {error && <p className="error small">{error}</p>}
      </div>
    );
  }
  const edit = () => { setText(own ?? ''); setError(null); setEditing(true); };
  const showLink = canEdit && !hideButton && !!startLabel;
  const label = chain.join(' > ');
  const starts = startLabel ? <p className="muted small">{t('rama.empieza', { jugada: startLabel })}</p> : null;
  if (own) {
    return (
      <div className="branch-name">
        <p className="branch-name-text"><strong>{t('rama.rama', { name: label })}</strong></p>
        {starts}
        {showLink && <button className="link" onClick={edit}>{t('rama.cambiar')}</button>}
      </div>
    );
  }
  if (chain.length === 0 && !showLink) return null;
  return (
    <div className="branch-name">
      {chain.length > 0 && <p className="muted small branch-name-text">{t('rama.rama', { name: label })}</p>}
      {starts}
      {showLink && <button className="link" onClick={edit}>{t('rama.poner')}</button>}
    </div>
  );
}
