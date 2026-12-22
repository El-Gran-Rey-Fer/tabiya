import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from './Icon';
import { StaticBoard } from './MiniBoard';
import { LICHESS_STUDY_URL, PARTNERS, studyUrl, type PartnerCourse } from '../data/partners';
import { fetchLichessStudy } from '../lib/gamesStore';
import { alreadyImported, planStudyImport } from '../lib/partnerImport';
import { listRepertoires, saveRepertoire } from '../lib/store';
import { needsOnline, useOnline } from '../lib/useOnline';

/** Iniciales para el círculo de la cabecera cuando no hay foto. */
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/** Conseguir repertorios: estudios gratuitos de partners que se añaden con un toque, y dónde buscar más. */
export function GetMore() {
  const { t } = useTranslation();
  const online = useOnline();
  const off = online ? undefined : needsOnline();
  const [names, setNames] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ study: string; message: string } | null>(null);

  const refresh = useCallback(() => {
    listRepertoires({ onFresh: (l) => setNames(l.map((r) => r.name)) }).then((l) => setNames(l.map((r) => r.name))).catch(() => undefined);
  }, []);
  useEffect(refresh, [refresh]);

  async function add(course: PartnerCourse) {
    setBusy(course.study);
    setError(null);
    try {
      const [study, chapter] = course.study.split('/');
      void chapter; // se importa el estudio entero: el capítulo del enlace es solo el que se estaba viendo
      const text = await fetchLichessStudy(study);
      const plan = planStudyImport(text, course.title, { white: t('colorMin.white'), black: t('colorMin.black') }, course.color);
      if (plan.length === 0) throw new Error(t('conseguir.sinColor'));
      for (const p of plan) await saveRepertoire(p.name, p.repertoire);
      refresh();
    } catch (e) {
      setError({ study: course.study, message: e instanceof Error ? e.message : String(e) });
    }
    setBusy(null);
  }

  return (
    <div className="get-more">
      <h2>{t('conseguir.titulo')}</h2>
      <p className="muted">{t('conseguir.intro')}</p>
      {PARTNERS.map((p) => (
        <section key={p.id} className="today-section" aria-labelledby={`partner-${p.id}`}>
          <header className="get-more-author">
            <span className="get-more-avatar" aria-hidden={p.photo ? undefined : true}>
              {p.photo ? <img src={p.photo} alt={p.name} /> : initials(p.name)}
            </span>
            <div>
              <p className="get-more-name">{p.name}</p>
              <h3 id={`partner-${p.id}`}>{p.freeTitle}</h3>
            </div>
          </header>
          <div className="welcome-card get-more-promo">
            <p>{p.promo.text}</p>
            <span className="get-more-links">
              {p.promo.links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a>)}
            </span>
          </div>
          {(['white', 'black'] as const).map((color) => {
            const courses = p.courses.filter((c) => (c.color ?? 'white') === color);
            if (courses.length === 0) return null;
            return (
          <div key={color} className="get-more-group">
            <h4>{t(color === 'white' ? 'conseguir.conBlancas' : 'conseguir.conNegras')}</h4>
          <div className="welcome-cards">
            {courses.map((c) => {
              const have = alreadyImported(c.title, names);
              return (
                <div key={c.study} className="welcome-card" data-testid="curso">
                  {c.fen && <div className="get-more-board"><StaticBoard fen={c.fen} orientation={c.color === 'black' ? 'black' : 'white'} /></div>}
                  {c.curso && <p className="get-more-curso">{t('conseguir.delCurso', { curso: c.curso, autor: p.name.split(' ')[0] })}</p>}
                  <h3><Icon name="book" />{c.title}</h3>
                  <p>{c.description}</p>
                  <p><a href={studyUrl(c.study)} target="_blank" rel="noopener noreferrer">{t('conseguir.verEstudio')}</a></p>
                  {have
                    ? <button className="with-ico" disabled><Icon name="check" />{t('conseguir.yaLo')}</button>
                    : <button className="primary with-ico" disabled={!online || busy !== null} title={off} onClick={() => add(c)}>
                        <Icon name="plus" />{busy === c.study ? t('conseguir.anadiendo') : t('conseguir.anadir')}
                      </button>}
                  {error?.study === c.study && <p className="error">{error.message}</p>}
                </div>
              );
            })}
          </div>
          </div>
            );
          })}
        </section>
      ))}
      <section className="today-section">
        <h3>{t('conseguir.masTitulo')}</h3>
        <p className="muted">{t('conseguir.masTexto')} <a href={LICHESS_STUDY_URL} target="_blank" rel="noopener noreferrer">{t('conseguir.masEnlace')}</a></p>
      </section>
    </div>
  );
}
