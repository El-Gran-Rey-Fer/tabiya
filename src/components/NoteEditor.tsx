import { useTranslation } from 'react-i18next';
import type { Brush } from '../lib/noteEdit';
import type { NoteShape, PositionNote } from '../lib/repertoire';

/** Colores reales de las flechas del tablero (los mismos que en Board.tsx). */
export const BRUSHES: { brush: Brush; color: string; label: 'verde' | 'rojo' | 'azul' | 'amarillo' }[] = [
  { brush: 'green', color: '#1d6f7c', label: 'verde' },
  { brush: 'red', color: '#9c3b32', label: 'rojo' },
  { brush: 'blue', color: '#5a3530', label: 'azul' },
  { brush: 'yellow', color: '#c9a227', label: 'amarillo' },
];

/**
 * Nota de la posición actual: se ve (texto) o se edita (texto y selector de color;
 * las formas se dibujan tocando el tablero, que lo lleva el padre).
 */
export function NoteEditor({ note, editing, text, onText, brush, onBrush, saving, error, canEdit, hideButton, hideText, onEdit, onCancel, onSave }: {
  note: PositionNote | undefined;
  editing: boolean;
  text: string;
  onText: (v: string) => void;
  brush: NoteShape['brush'];
  onBrush: (b: NoteShape['brush']) => void;
  saving: boolean;
  error: string | null;
  /** false = sin conexión: el botón se ve apagado */
  canEdit: boolean;
  /** Sin botón (p. ej. mientras se introducen jugadas) */
  hideButton?: boolean;
  /** No enseña el texto al ver (otra caja ya lo enseña): solo el botón */
  hideText?: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const { t } = useTranslation();
  if (!editing) {
    if ((!note?.text.trim() || hideText) && hideButton) return null;
    return (
      <div className="note-box">
        {note?.text.trim() && !hideText && <p className="note-text study-plan-text">{note.text}</p>}
        {!hideButton && <div className="note-actions">
          <button disabled={!canEdit} title={!canEdit ? t('comun.necesitaConexion') : undefined} onClick={onEdit}>
            {note ? t('nota.editar') : t('nota.anadir')}
          </button>
        </div>}
      </div>
    );
  }
  return (
    <div className="note-box">
      <textarea aria-label={t('nota.texto')} value={text} onChange={(e) => onText(e.target.value)} disabled={saving} />
      <div className="note-colors" role="group" aria-label={t('nota.color')}>
        {BRUSHES.map((b) => (
          <button key={b.brush} className="note-color" style={{ background: b.color }} aria-label={t(`nota.${b.label}`)}
            aria-pressed={brush === b.brush} onClick={() => onBrush(b.brush)} />
        ))}
      </div>
      <p className="muted small">{t('nota.ayuda')}</p>
      <div className="note-actions">
        <button className="primary" disabled={saving} onClick={onSave}>{saving ? t('comun.guardando') : t('comun.guardar')}</button>
        <button disabled={saving} onClick={onCancel}>{t('comun.cancelar')}</button>
      </div>
      {error && <p className="error small">{t('nota.error', { error })}</p>}
    </div>
  );
}
