import { useTranslation } from 'react-i18next';
import { useOnline, usePendingReviews } from '../lib/useOnline';
import { useGamesReviewProgress } from '../lib/gamesStore';
import { pastillaRepaso } from './RepasoProgreso';

/** Aviso discreto: sin conexión, repasos guardados pendientes de subir y, mientras corre, el progreso del reprocesado. */
export function OfflineStatus() {
  const { t } = useTranslation();
  const online = useOnline();
  const pending = usePendingReviews();
  const review = useGamesReviewProgress();
  const p = pastillaRepaso(online, pending, review);
  if (!p.visible) return null;
  return (
    <span className={`offline-status${online ? '' : ' off'}`} title={t('offline.titulo')}>
      {!online && t('offline.sinConexion')}
      {!online && (p.enMarcha || pending > 0) && ' · '}
      {p.enMarcha ? (
        <span className="offline-progreso">
          {t('offline.porcentaje', { pct: p.pct ?? 0 })}
          <span className="repaso-barra" role="presentation"><span style={{ width: `${p.pct ?? 0}%` }} /></span>
          {pending > 0 && <small className="offline-por-subir">{t('offline.porSubirCorto', { count: pending })}</small>}
        </span>
      ) : (
        pending > 0 && t('offline.porSubir', { count: pending })
      )}
    </span>
  );
}
