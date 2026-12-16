import { useTranslation } from 'react-i18next';
import { numero } from '../i18n';
import type { LeakRow } from '../lib/gamesStore';
import { moveLabel } from './Cuentas';
import { Skeleton } from './Skeleton';

/**
 * "Para estudiar": las fugas que más puntos te cuestan. Cada una lleva su botón: Estudiar (te sales tú del
 * libro) o Añadir (se sale el rival y falta la jugada en tu libro). Con `leaks` a null se enseña el esqueleto;
 * si falla la petición, un aviso corto; sin fugas, un vacío amable.
 */
export function StatsLeaks({ leaks, failed, nameOf, onAct }: {
  leaks: LeakRow[] | null;
  failed?: boolean;
  nameOf: (x: LeakRow) => string;
  onAct: (x: LeakRow) => void;
}) {
  const { t } = useTranslation();
  return (
    <section className="leaks" aria-label={t('fugas.titulo')}>
      <h3>{t('fugas.titulo')}</h3>
      {leaks === null ? (failed ? <p className="muted sin-fugas">{t('fugas.error')}</p> : <Skeleton kind="importantes" />)
        : leaks.length === 0 ? <p className="muted sin-fugas">{t('fugas.vacio')}</p> : (
          <ul className="imp-list leak-list">
            {leaks.map((x) => {
              const nombre = nameOf(x);
              const accion = x.kind === 'mine' ? t('fugas.estudiar') : t('fugas.anadir');
              return (
                <li key={`${x.kind}|${x.user_color}|${x.epd}|${x.san ?? ''}`} className="imp-card leak-card" data-kind={x.kind}>
                  <p className="imp-frase leak-nombre">
                    <strong>{nombre}</strong>{x.san && <> <span className="leak-jugada">{moveLabel(x.ply, x.san)}</span></>}
                  </p>
                  <p className="muted leak-linea">
                    {t('fugas.linea', { count: x.lost, n: numero(x.games), pts: numero(x.lost, { maximumFractionDigits: 1 }) })}
                  </p>
                  <div className="imp-actions">
                    <button className="primary" aria-label={`${accion}: ${nombre}`} onClick={() => onAct(x)}>{accion}</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
    </section>
  );
}
