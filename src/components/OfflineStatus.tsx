import { useTranslation } from 'react-i18next';
import { useOnline, usePendingReviews } from '../lib/useOnline';

/** Aviso discreto: sin conexión, y repasos guardados pendientes de subir. */
export function OfflineStatus() {
  const { t } = useTranslation();
  const online = useOnline();
  const pending = usePendingReviews();
  if (online && pending === 0) return null;
  return (
    <span className={`offline-status${online ? '' : ' off'}`} title={t('offline.titulo')}>
      {!online && t('offline.sinConexion')}
      {!online && pending > 0 && ' · '}
      {pending > 0 && t('offline.porSubir', { count: pending })}
    </span>
  );
}
