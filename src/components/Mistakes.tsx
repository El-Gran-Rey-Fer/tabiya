import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from './Icon';
import { StaticBoard } from './MiniBoard';
import { useOpenAt } from './PickRepertoire';
import { moveLabel } from './Cuentas';
import { loadMistakes, type Mistake } from '../lib/mistakes';
import { epdToFen, type RepertoireSummary } from '../lib/store';
import { Fuga } from './estx/Fugas';
import type { Leak } from '../lib/estadisticasApi';
import { fecha } from '../i18n';

/** "19 de noviembre", con el año si no es el actual. */
function dayOf(iso: string): string {
  const d = new Date(iso);
  return fecha(d, { day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
}

/**
 * Los errores que más repites en tus partidas, con un botón para practicar cada posición.
 * Carga aparte: si tarda o falla, el resto del Inicio se ve igual. Sin errores no se pinta nada.
 */
export function Mistakes({ reps, tick, onTrain, onSeeAll }: {
  reps: RepertoireSummary[];
  /** Sube cuando las salidas del libro se han recalculado */
  tick: number;
  onTrain: (repertoireId: string, epd: string) => void;
  onSeeAll: () => void;
}) {
  const { t } = useTranslation();
  const [list, setList] = useState<Mistake[]>([]);
  const { go, picker } = useOpenAt({ open: onTrain, train: onTrain });

  useEffect(() => {
    let live = true;
    const set = (l: Mistake[]) => { if (live) setList(l); };
    loadMistakes({ onFresh: set }).then(set).catch(() => undefined);
    return () => { live = false; };
  }, [tick]);

  if (!list.length) return null;
  const repeated = list[0].repeated;

  return (
    <section className="today-section mistakes">
      <div className="today-head">
        <h2>{t(repeated ? 'errores_inicio.repetidos' : 'errores_inicio.ultimos')}</h2>
        <button className="link" onClick={onSeeAll}>{t('errores_inicio.verTodos')}</button>
      </div>
      {repeated && <p className="muted">{t('errores_inicio.mes')}</p>}
      <div className="mistake-list">
        {list.map((m) => (
          <article key={m.epd + m.color} className="mistake">
            <div className="tab"><StaticBoard fen={epdToFen(m.epd)} orientation={m.color} arrows={[{ san: m.played, brush: 'red' }]} /></div>
            <div className="datos">
              <span className="veces">{t('errores_inicio.veces', { count: m.times })}</span>
              {m.lastAt && <span className="muted">{t('errores_inicio.ultimaVez', { fecha: dayOf(m.lastAt) })}</span>}
              <span className="muted">{reps.find((r) => r.id === m.repertoireId)?.name ?? t(`color.${m.color}`)}</span>
              <span>{t('errores_inicio.jugaste')} <b>{moveLabel(m.ply, m.played)}</b></span>
              <span className="muted">{t('errores_inicio.pregunta')}</span>
            </div>
            <button className="with-ico" onClick={() => void go('train', m.epd, m.color, m.repertoireId)}><Icon name="play" />{t('errores_inicio.practicar')}</button>
          </article>
        ))}
      </div>
      {picker}
    </section>
  );
}

/** "Lo que más urge": donde te sales tú y aún no has acertado estudiando (las mismas tarjetas que Estadísticas). */
export function Urgent({ leaks, onTrain, onSeeAll }: {
  leaks: Leak[];
  onTrain: (repertoireId: string, epd: string) => void;
  onSeeAll: () => void;
}) {
  const { t } = useTranslation();
  const { go, picker } = useOpenAt({ open: onTrain, train: onTrain });
  return (
    <section className="today-section mistakes">
      <div className="today-head">
        <h2>{t('hoy.urge')}</h2>
        <button className="link" onClick={onSeeAll}>{t('errores_inicio.verTodos')}</button>
      </div>
      <div className="estx urge">
        {leaks.map((l) => (
          <Fuga key={`${l.color}|${l.epd}`} leak={l} kind="mine" onAct={() => (l.rep ? onTrain(l.rep, l.epd) : void go('train', l.epd, l.color))} />
        ))}
      </div>
      {picker}
    </section>
  );
}
