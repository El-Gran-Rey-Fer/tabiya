import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Nombre de la rama en la posición actual. Si la posición tiene nombre propio se ve (y se puede cambiar);
 * si solo lo hereda del camino, se ve en pequeño y se puede poner uno aquí; sin nombre, un enlace para ponerlo.
 * Sin permiso de edición y sin nombre propio ni heredado no se muestra nada.
 */
export function BranchName({ own, inherited, canEdit, hideButton, resetKey, onSave }: {
  own: string | undefined;
  inherited: string | undefined;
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
  const showLink = canEdit && !hideButton;
  if (own) {
    return (
      <div className="branch-name">
        <p className="branch-name-text"><strong>{t('rama.rama', { name: own })}</strong></p>
        {showLink && <button className="link" onClick={edit}>{t('rama.cambiar')}</button>}
      </div>
    );
  }
  if (inherited) {
    return (
      <div className="branch-name">
        <p className="muted small branch-name-text">{t('rama.rama', { name: inherited })}</p>
        {showLink && <button className="link" onClick={edit}>{t('rama.ponerAqui')}</button>}
      </div>
    );
  }
  if (!showLink) return null;
  return (
    <div className="branch-name">
      <button className="link" onClick={edit}>{t('rama.poner')}</button>
    </div>
  );
}
