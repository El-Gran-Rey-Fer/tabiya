import { useTranslation } from 'react-i18next';
import { numero } from '../i18n';
import type { LeakRow } from '../lib/gamesStore';
import { moveLabel } from './Cuentas';
import { Skeleton } from './Skeleton';

/** Cómo se ve una fuga: el nombre propio de su rama, el repertorio al que pertenece y si el nombre es el del repertorio. */
export interface LeakInfo { name: string; repName?: string }

/**
 * "Para estudiar": las fugas que más puntos te cuestan, en tarjetas como las del resto de Estadísticas.
 * Arriba, repertorio y color; de título, la jugada y la rama; a la derecha, partidas y puntos perdidos con una
 * barra proporcional a la mayor fuga; y el botón principal: Estudiar (te sales tú) o Añadir (se sale el rival y
 * falta en tu libro). Con `leaks` a null, esqueleto (o aviso si falló); sin fugas, un vacío amable.
 */
export function StatsLeaks({ leaks, failed, infoOf, onAct }: {
  leaks: LeakRow[] | null;
  failed?: boolean;
  infoOf: (x: LeakRow) => LeakInfo;
  onAct: (x: LeakRow) => void;
}) {
  const { t } = useTranslation();
  const max = Math.max(1, ...(leaks ?? []).map((x) => x.lost));
  return (
    <section className="leaks" aria-label={t('fugas.titulo')}>
      <h3>{t('fugas.titulo')}</h3>
      {leaks === null ? (failed ? <p className="muted sin-fugas">{t('fugas.error')}</p> : <Skeleton kind="importantes" />)
        : leaks.length === 0 ? <p className="muted sin-fugas">{t('fugas.vacio')}</p> : (
          <ul className="leak-list">
            {leaks.map((x) => {
              const { name, repName } = infoOf(x);
              const accion = x.kind === 'mine' ? t('fugas.estudiar') : t('fugas.anadir');
              return (
                <li key={`${x.kind}|${x.user_color}|${x.epd}|${x.san ?? ''}`} className="leak-card" data-kind={x.kind}>
                  <p className="leak-meta">{[repName, t(`color.${x.user_color}`)].filter(Boolean).join(' · ')}</p>
                  <div className="leak-head">
                    <div className="leak-title">
                      {x.san && <strong className="leak-jugada">{moveLabel(x.ply, x.san)}</strong>}
                      <span className="leak-nombre">{name}</span>
                    </div>
                    <dl className="leak-nums">
                      <div><dd>{numero(x.games)}</dd><dt>{t('fugas.partidas', { count: x.games })}</dt></div>
                      <div><dd>{numero(x.lost, { maximumFractionDigits: 1 })}</dd><dt>{t('fugas.puntos', { count: x.lost })}</dt></div>
                    </dl>
                  </div>
                  <div className="leak-bar" aria-hidden="true"><div style={{ width: `${Math.max(4, Math.round((x.lost / max) * 100))}%` }} /></div>
                  <button className="primary leak-btn" aria-label={`${accion}: ${name}`} onClick={() => onAct(x)}>{accion}</button>
                </li>
              );
            })}
          </ul>
        )}
    </section>
  );
}
