import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from './Icon';
import { StaticBoard } from './MiniBoard';
import { useOpenAt } from './PickRepertoire';
import { moveLabel } from './Cuentas';
import { loadMistakes, todayMistakes, type Mistake } from '../lib/mistakes';
import { epdToFen, type RepertoireSummary } from '../lib/store';
import { fecha } from '../i18n';

/** "19 de noviembre", con el año si no es el actual. */
function dayOf(iso: string): string {
  const d = new Date(iso);
  return fecha(d, { day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
}

/**
 * Los errores que más repites en tus partidas, con un botón para practicar cada posición.
 * Carga aparte: si tarda o falla, el resto del Inicio se ve igual. Sin errores pinta `none`.
 */
export function Mistakes({ reps, tick, onTrain, onSeeAll, none }: {
  reps: RepertoireSummary[];
  /** Sube cuando las salidas del libro se han recalculado */
  tick: number;
  /** Lo que se enseña si no hay ningún error */
  none?: ReactNode;
  onTrain: (repertoireId: string, epd: string) => void;
  onSeeAll: () => void;
}) {
  const { t } = useTranslation();
  const [list, setList] = useState<Mistake[] | null>(null); // null: aún no se sabe
  const { go, picker } = useOpenAt({ open: onTrain, train: onTrain });

  useEffect(() => {
    let live = true;
    const set = (l: Mistake[]) => { if (live) setList(l); };
    loadMistakes({ onFresh: set }).then(set).catch(() => { if (live) setList((l) => l ?? []); });
    return () => { live = false; };
  }, [tick]);

  if (!list) return null;
  const shown = todayMistakes(list);
  if (!shown.length) return none;
  const repeated = shown[0].repeated;

  return (
    <section className="today-section mistakes">
      <div className="today-head">
        <h2>{t(repeated ? 'errores_inicio.repetidos' : 'errores_inicio.ultimos')}</h2>
        <button className="link" onClick={onSeeAll}>{t('errores_inicio.verTodos')}</button>
      </div>
      {repeated && <p className="muted">{t('errores_inicio.mes')}</p>}
      <div className="mistake-list">
        {shown.map((m) => (
          <article key={m.epd + m.color} className={m.done ? 'mistake done' : 'mistake'}>
            {m.done && <span className="hecho" role="img" aria-label={t('errores_inicio.acertado')}><Icon name="check" /></span>}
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
