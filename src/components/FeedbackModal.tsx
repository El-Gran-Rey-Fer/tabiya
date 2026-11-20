import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal } from './Modal';
import { FEEDBACK_KINDS, FEEDBACK_MAX, sendFeedback, type FeedbackKind } from '../lib/feedback';
import { useOnline } from '../lib/useOnline';

/** Ventana para mandar un fallo, una idea o cualquier comentario. */
export function FeedbackModal({ screen, onClose }: { screen: string; onClose: () => void }) {
  const { t } = useTranslation();
  const online = useOnline();
  const [kind, setKind] = useState<FeedbackKind>('fallo');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await sendFeedback(kind, text, screen);
      setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (sent)
    return (
      <Modal title={t('comentarios.titulo')} onClose={onClose} footer={<button className="primary" onClick={onClose}>{t('comun.cerrar')}</button>}>
        <p>{t('comentarios.gracias')}</p>
      </Modal>
    );

  return (
    <Modal title={t('comentarios.titulo')} onClose={onClose} footer={<>
      <button onClick={onClose}>{t('comun.cancelar')}</button>
      <button className="primary" disabled={busy || !online || !text.trim()} title={online ? undefined : t('comentarios.sinConexion')} onClick={send}>
        {busy ? t('comentarios.enviando') : t('comentarios.enviar')}
      </button>
    </>}>
      <div className="feedback">
        <div className="theme-pick" role="radiogroup" aria-label={t('comentarios.tipo')}>
          {FEEDBACK_KINDS.map((k) => (
            <button key={k} role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>{t(`comentarios.tipos.${k}`)}</button>
          ))}
        </div>
        <textarea rows={6} maxLength={FEEDBACK_MAX} autoFocus value={text} onChange={(e) => setText(e.target.value)}
          placeholder={t(`comentarios.pista.${kind}`)} aria-label={t('comentarios.texto')} />
        <p className="muted small">{t('comentarios.nota')}</p>
        {!online && <p className="muted small">{t('comentarios.sinConexion')}</p>}
        {error && <p className="error">{error}</p>}
      </div>
    </Modal>
  );
}
