import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from './Icon';
import { StaticBoard } from './MiniBoard';
import { LICHESS_SOURCE, LICHESS_STUDY_URL, PARTNERS, studyUrl, type Partner, type PartnerCourse } from '../data/partners';
import { fetchLichessStudy } from '../lib/gamesStore';
import { alreadyImported, planStudyImport } from '../lib/partnerImport';
import {
  APERTURAS, EMPTY_FILTER, aperturaActiva, countWith, featuredPartnerId, filterCourses, isDisabled,
  onlyLichess, showLichessCard, toggleApertura, toggleColor, type FilterState,
} from '../lib/getMoreFilter';
import { listRepertoires, saveRepertoire } from '../lib/store';
import { needsOnline, useOnline } from '../lib/useOnline';

/** Pestaña "Todos": ningún creador marcado. El resto son un partner o Lichess (que no es un curso). */
const TODOS = 'todos';
const LICHESS_LOGO = '/lichess-logo.png';

/** Texto de cada opción de Apertura */
const APERTURA_TEXTO = {
  'juego-e4': 'conseguir.apJuegoE4',
  'contra-e4': 'conseguir.apContraE4',
  'peon-rey': 'conseguir.apPeonRey',
  'juego-d4': 'conseguir.apJuegoD4',
  'contra-d4': 'conseguir.apContraD4',
  'peon-dama': 'conseguir.apPeonDama',
  otras: 'conseguir.apOtras',
} as const;

/** Iniciales para el círculo cuando no hay foto. */
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

function Avatar({ name, photo, size, decorative }: { name: string; photo?: string; size: 'sm' | 'lg'; decorative?: boolean }) {
  return (
    <span className={`get-more-avatar ${size}`} aria-hidden={decorative || undefined}>
      {photo ? <img src={photo} alt={decorative ? '' : name} /> : initials(name)}
    </span>
  );
}

/** Cabecera de un creador: foto, nombre y sus enlaces grandes (academia, cursos). */
function CabeceraCreador({ p }: { p: Partner }) {
  return (
    <header className="welcome-card get-more-cabecera">
      <div className="get-more-author">
        <Avatar name={p.name} photo={p.photo} size="lg" decorative />
        <div>
          <p className="get-more-name">{p.brand}</p>
          <h3>{p.name}</h3>
        </div>
      </div>
      <div className="get-more-botones">
        {p.promo.links.map((l) => (
          <a key={l.url} className="get-more-boton" href={l.url} target="_blank" rel="noopener noreferrer">{l.label} →</a>
        ))}
      </div>
    </header>
  );
}

/** Conseguir repertorios: un catálogo con filtros de búsqueda, color, apertura y creador. Estudios a un toque. */
export function GetMore() {
  const { t } = useTranslation();
  const online = useOnline();
  const off = online ? undefined : needsOnline();
  const [names, setNames] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ study: string; message: string } | null>(null);
  const [filter, setFilter] = useState<FilterState>(EMPTY_FILTER);
  const [panel, setPanel] = useState<'apertura' | null>(null);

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

  const hits = filterCourses(PARTNERS, filter);
  const destacado = featuredPartnerId(PARTNERS, filter, hits);
  const set = (patch: Partial<FilterState>) => setFilter((s) => ({ ...s, ...patch }));
  const togglePanel = () => setPanel(panel === 'apertura' ? null : 'apertura');

  // Un solo creador a la vez: la pestaña elegida. Sin elegir, la cabecera destacada si tiene resultados.
  const creadorElegido = filter.creators.length === 1 ? filter.creators[0] : null;
  const partnerId = creadorElegido ?? destacado;
  const cabecera = partnerId && partnerId !== LICHESS_SOURCE ? PARTNERS.find((p) => p.id === partnerId) : undefined;
  const elegirCreador = (id: string) => setFilter((s) => ({ ...s, creators: id === TODOS ? [] : [id] }));
  const otrosFiltros = filter.query.trim() !== '' || filter.color !== null || filter.firstMove !== null;
  const fmTexto = (fm: NonNullable<FilterState['firstMove']>) => (fm === 'e4' ? '1.e4' : fm === 'd4' ? '1.d4' : t('conseguir.apOtras'));

  const pestanas = [
    { id: TODOS, label: t('conseguir.todos'), photo: undefined, count: undefined },
    ...PARTNERS.map((p) => ({ id: p.id, label: p.brand, photo: p.photo, count: countWith(PARTNERS, filter, { creators: [p.id] }) })),
    { id: LICHESS_SOURCE, label: 'Lichess', photo: LICHESS_LOGO, count: undefined },
  ];

  function courseCard(p: Partner, c: PartnerCourse, featured: boolean) {
    const have = alreadyImported(c.title, names);
    return (
      <div key={`${p.id}-${c.study}`} className={`welcome-card get-more-card${featured ? ' destacado' : ''}`} data-testid="curso">
        {c.fen && <div className="get-more-board"><StaticBoard fen={c.fen} orientation={c.color === 'black' ? 'black' : 'white'} /></div>}
        <div className="get-more-texto">
          <p className="get-more-by">
            <Avatar name={p.name} photo={p.photo} size="sm" decorative />{p.brand}
            {featured && <span className="get-more-dest">{t('conseguir.destacado')}</span>}
          </p>
          <span className={`badge ${c.color}`}>{t(c.color === 'white' ? 'conseguir.blancas' : 'conseguir.negras')}</span>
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
      </div>
    );
  }

  return (
    <div className="get-more">
      <h2>{t('conseguir.titulo')}</h2>
      <p className="muted">{t('conseguir.intro')}</p>
      <input
        type="search"
        className="get-more-search"
        placeholder={t('conseguir.buscar')}
        aria-label={t('conseguir.buscar')}
        value={filter.query}
        onChange={(e) => set({ query: e.target.value })}
      />
      <div className="get-more-filters" role="group" aria-label={t('conseguir.filtrar')}>
        {(['white', 'black'] as const).map((color) => {
          const count = countWith(PARTNERS, filter, { color });
          const active = filter.color === color;
          return (
            <button key={color} type="button" className="get-more-chip" aria-pressed={active} disabled={isDisabled(count, active)}
              onClick={() => setFilter((s) => toggleColor(s, color))}>
              {t(color === 'white' ? 'conseguir.blancas' : 'conseguir.negras')} <span className="get-more-n">{count}</span>
            </button>
          );
        })}
        <button type="button" className="get-more-chip" aria-expanded={panel === 'apertura'} aria-controls="get-more-apertura" onClick={togglePanel}>
          {t('conseguir.apertura')} <span aria-hidden="true">▾</span>
        </button>
      </div>
      {panel === 'apertura' && (
        <div id="get-more-apertura" className="get-more-panel" role="group" aria-label={t('conseguir.apertura')}>
          {APERTURAS.map((o) => {
            const active = aperturaActiva(filter, o);
            const count = countWith(PARTNERS, filter, { firstMove: o.firstMove, color: o.color ?? filter.color });
            return (
              <button key={o.id} type="button" className="get-more-option" aria-pressed={active} disabled={isDisabled(count, active)}
                onClick={() => setFilter((s) => toggleApertura(s, o))}>
                {t(APERTURA_TEXTO[o.id as keyof typeof APERTURA_TEXTO])} <span className="get-more-n">{count}</span>
              </button>
            );
          })}
        </div>
      )}
      {otrosFiltros && (
        <div className="get-more-activos" aria-label={t('conseguir.filtrosActivos')}>
          {filter.query.trim() !== '' && (
            <button type="button" className="get-more-chip activo" onClick={() => set({ query: '' })}>“{filter.query.trim()}” <span aria-hidden="true">✕</span></button>
          )}
          {filter.color && (
            <button type="button" className="get-more-chip activo" onClick={() => set({ color: null })}>
              {t(filter.color === 'white' ? 'conseguir.blancas' : 'conseguir.negras')} <span aria-hidden="true">✕</span>
            </button>
          )}
          {filter.firstMove && (
            <button type="button" className="get-more-chip activo" onClick={() => set({ firstMove: null })}>{fmTexto(filter.firstMove)} <span aria-hidden="true">✕</span></button>
          )}
          <button type="button" className="get-more-borrar" onClick={() => set({ query: '', color: null, firstMove: null })}>{t('conseguir.borrarFiltros')}</button>
        </div>
      )}
      <p className="get-more-count" aria-live="polite">{t('conseguir.resultados', { count: hits.length })}</p>
      <div className="get-more-cuerpo">
        <div className="get-more-creadores" role="group" aria-label={t('conseguir.creador')}>
          {pestanas.map((c) => {
            const active = c.id === TODOS ? filter.creators.length === 0 : filter.creators.includes(c.id);
            return (
              <button key={c.id} type="button" className="get-more-creador" aria-pressed={active}
                disabled={c.count !== undefined && isDisabled(c.count, active)} onClick={() => elegirCreador(c.id)}>
                {c.photo && <Avatar name={c.label} photo={c.photo} size="sm" decorative />}
                <span>{c.label}</span>
                {c.count !== undefined && <span className="get-more-n">{c.count}</span>}
              </button>
            );
          })}
        </div>
        <div className="get-more-principal">
          {cabecera && <CabeceraCreador p={cabecera} />}
          {hits.length > 0 && (
            <div className="get-more-list">{hits.map((h) => courseCard(h.partner, h.course, destacado === h.partner.id))}</div>
          )}
          {hits.length === 0 && !onlyLichess(filter) && (
            <div className="welcome-card get-more-vacio">
              <p>{t('conseguir.sinResultados')}</p>
              <p className="get-more-links">
                <button type="button" onClick={() => setFilter(EMPTY_FILTER)}>{t('conseguir.borrarFiltros')}</button>
                {!showLichessCard(filter) && <a href={LICHESS_STUDY_URL} target="_blank" rel="noopener noreferrer">{t('conseguir.masEnlace')}</a>}
              </p>
            </div>
          )}
          {showLichessCard(filter) && (
            <section className="get-more-fuente" aria-labelledby="lichess-fuente">
              <header className="welcome-card get-more-cabecera">
                <div className="get-more-author">
                  <Avatar name="Lichess" photo={LICHESS_LOGO} size="lg" decorative />
                  <div>
                    <p className="get-more-name">Lichess</p>
                    <h3 id="lichess-fuente">{t('conseguir.masTitulo')}</h3>
                  </div>
                </div>
                <div className="get-more-botones">
                  <a className="get-more-boton" href={LICHESS_STUDY_URL} target="_blank" rel="noopener noreferrer">{t('conseguir.buscarLichess')}</a>
                </div>
              </header>
              <p className="muted">{t('conseguir.masTexto')}</p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
