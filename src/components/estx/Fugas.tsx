import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StaticBoard } from '../MiniBoard';
import { moveLabel } from '../Cuentas';
import { Nada, Seg } from './Primitives';
import { epdToFen } from '../../lib/store';
import type { Leak, Leaks } from '../../lib/estadisticasApi';

type Kind = keyof Leaks;
const KINDS: Kind[] = ['mine', 'gap'];

/** Una posición donde pierdes puntos: tablero con lo que se jugó en rojo y el botón para arreglarlo. */
export function Fuga({ leak, kind, onAct }: { leak: Leak; kind: Kind; onAct: (l: Leak) => void }) {
  const { t } = useTranslation();
  const result = [
    leak.win > 0 && t('est.fugas.ganadas', { count: leak.win }),
    leak.draw > 0 && t('est.fugas.tablas', { count: leak.draw }),
    leak.loss > 0 && t('est.fugas.perdidas', { count: leak.loss }),
  ].filter(Boolean).join(', ');
  return (
    <article className="card fuga">
      <div className="tab"><StaticBoard fen={epdToFen(leak.epd)} orientation={leak.color} arrows={[{ san: leak.played, brush: 'red' }]} /></div>
      <div className="datos">
        <span className="veces">{t(kind === 'mine' ? 'est.fugas.fallaste' : 'est.fugas.jugaron', { count: leak.games })}</span>
        <span><b>{leak.rep ? leak.rep_name : t('est.fugas.sinRepertorio')}</b> · <span className="jugada">{moveLabel(leak.ply, leak.played)}</span></span>
        <span className="muted small">{result}</span>
        <button type="button" className={kind === 'mine' ? 'btn' : 'btn alt'} onClick={() => onAct(leak)}>
          {t(kind === 'mine' ? 'est.fugas.practicar' : 'est.fugas.elegir')}
        </button>
      </div>
    </article>
  );
}

/** "Dónde pierdes puntos": en el móvil, dos pestañas; en el ordenador, dos columnas. */
export function Fugas({ leaks, onPractice, onAnswer }: { leaks: Leaks; onPractice: (l: Leak) => void; onAnswer: (l: Leak) => void }) {
  const { t } = useTranslation();
  const [show, setShow] = useState<Kind>('mine');
  return (
    <>
      <div className="fugas-tabs">
        <Seg label={t('est.fugas.ver')} value={show} onChange={setShow} options={KINDS.map((k) => ({ value: k, label: t(`est.fugas.${k}`) }))} />
      </div>
      <div className="fugas" data-ver={show}>
        {KINDS.map((k) => (
          <div key={k} className={k}>
            <h3>{t(`est.fugas.${k}`)}</h3>
            <div className="list">
              {leaks[k].length === 0 ? <Nada text={t('est.fugas.nada')} /> : leaks[k].map((l) => (
                <Fuga key={`${l.color}|${l.epd}|${l.played}`} leak={l} kind={k} onAct={k === 'mine' ? onPractice : onAnswer} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
