import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from './Icon';
import { StaticBoard } from './MiniBoard';
import { AddRepertoiresModal } from './RepertoireModals';
import { PARTNERS, type PartnerCourse } from '../data/partners';
import { addCourse } from '../lib/addCourse';
import { needsOnline, useOnline } from '../lib/useOnline';

/** Los tres cursos que se ofrecen en el primer paso. */
const STARTERS = ['l6epcBjS', 'hZOPK71d', '6IhAeboC'];

/** "Termina de configurar tu cuenta": cuatro pasos; el primero sin hacer sale abierto. */
export function FirstSteps({ done, existingNames, onClose, onCreated, onPractice, onConnect, onErrors, onSeeAll }: {
  done: [boolean, boolean, boolean, boolean];
  existingNames: string[];
  onClose: () => void;
  onCreated: (ids: string[]) => void;
  /** Sin nada que practicar, no se pasa */
  onPractice?: () => void;
  onConnect: () => void;
  onErrors: () => void;
  onSeeAll: () => void;
}) {
  const { t } = useTranslation();
  const online = useOnline();
  const off = online ? undefined : needsOnline();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const active = done.indexOf(false);
  const count = done.filter(Boolean).length;
  const partner = PARTNERS[0];
  const starters = STARTERS.flatMap((id) => partner.courses.filter((c) => c.study.split('/')[0] === id));

  async function add(course: PartnerCourse) {
    setBusy(course.study);
    setError(null);
    try {
      const ids = await addCourse(course, { white: t('colorMin.white'), black: t('colorMin.black') });
      onCreated(ids);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  }

  const step = (i: number, key: 'repertorio' | 'practicar' | 'lichess' | 'errores', action?: React.ReactNode, body?: React.ReactNode) => (
    <li className={`paso${done[i] ? ' hecho' : i === active ? ' activo' : ''}`} data-paso={key}>
      <span className="num" aria-hidden="true">{done[i] ? <Icon name="check" /> : i + 1}</span>
      <h3>{t(`pasos.${key}`)}{done[i] && <span className="sr-only"> ({t('pasos.hecho')})</span>}</h3>
      {!done[i] && <p className="txt">{t(`pasos.${key}Texto`)}</p>}
      {!done[i] && action}
      {!done[i] && i === active && body}
    </li>
  );

  return (
    <section className="pasos-inicio">
      <div className="ini-cab">
        <h2>{t('pasos.titulo')}</h2>
        <div className="ini-prog">
          <span>{t('pasos.progreso', { count })}</span>
          <span className="rep-bar" aria-hidden="true"><span className="learned" style={{ width: `${count * 25}%` }} /></span>
          <button className="link" onClick={onClose}>{t('pasos.cerrar')}</button>
        </div>
      </div>
      <ol className="pasos">
        {step(0, 'repertorio', undefined, (
          <>
            <div className="cat">
              {starters.map((c) => (
                <article key={c.study}>
                  <div className="tab"><StaticBoard fen={c.fen!} orientation={c.color} /></div>
                  <span className="por"><img src={partner.photo} alt="" />{partner.brand}</span>
                  <strong>{c.title} <span className={`badge ${c.color}`}>{t(`color.${c.color}`)}</span></strong>
                  <button className="primary with-ico" disabled={!online || busy !== null} title={off} aria-label={t('pasos.anadirCurso', { name: c.title })} onClick={() => add(c)}>
                    <Icon name="plus" />{busy === c.study ? t('conseguir.anadiendo') : t('conseguir.anadir')}
                  </button>
                </article>
              ))}
            </div>
            {error && <p className="error otras">{error}</p>}
            <div className="otras">
              <button className="link" onClick={onSeeAll}>{t('pasos.verTodos')}</button>
              <button className="link" disabled={!online} title={off} onClick={() => setAdding(true)}>{t('pasos.elMio')}</button>
              <button className="link" disabled={!online} title={off} onClick={() => setAdding(true)}>{t('pasos.aMano')}</button>
            </div>
          </>
        ))}
        {step(1, 'practicar', done[0] && onPractice && <button className={active === 1 ? 'primary' : ''} onClick={onPractice}>{t('pasos.practicarBoton')}</button>)}
        {step(2, 'lichess', <button className={active === 2 ? 'primary' : ''} onClick={onConnect}>{t('pasos.conectar')}</button>)}
        {step(3, 'errores', done[0] && done[2] && <button className={active === 3 ? 'primary' : ''} onClick={onErrors}>{t('pasos.verErrores')}</button>)}
      </ol>
      {adding && (
        <AddRepertoiresModal existingNames={existingNames}
          onClose={() => setAdding(false)} onCreated={(ids) => { setAdding(false); onCreated(ids); }} />
      )}
    </section>
  );
}
