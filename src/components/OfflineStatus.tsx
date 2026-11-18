import { useOnline, usePendingReviews } from '../lib/useOnline';

/** Aviso discreto: sin conexión, y repasos guardados pendientes de subir. */
export function OfflineStatus() {
  const online = useOnline();
  const pending = usePendingReviews();
  if (online && pending === 0) return null;
  return (
    <span className={`offline-status${online ? '' : ' off'}`} title="Los repasos se guardan en este dispositivo y se suben solos al volver la conexión">
      {!online && 'Sin conexión'}
      {!online && pending > 0 && ' · '}
      {pending > 0 && `${pending} ${pending === 1 ? 'repaso' : 'repasos'} por subir`}
    </span>
  );
}
