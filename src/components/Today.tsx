import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { Welcome } from './Welcome';
import { useOpenAt } from './PickRepertoire';
import { moveLabel } from './Cuentas';
import { gamesPage, type StoredGame } from '../lib/gamesStore';
import { listRepertoires, loadProgress, type Progress, type RepertoireSummary } from '../lib/store';
import { fecha } from '../i18n';

export type PracticeMode = 'due' | 'new';
export interface PracticeItem { id: string; name: string }

const RECENT_DAYS = 30;

const unseenOf = (r: RepertoireSummary, p?: Progress) => Math.max(0, r.moveCount - (p?.learned ?? 0) - (p?.learning ?? 0));

/**
 * Pantalla de inicio: lo que toca hoy en todos los repertorios, para empezar
 * con un botón sin elegir repertorio.
 */
export function Today({ onOpen, onPractice, onSeeAll, onOpenAt }: {
  onOpen: (id: string) => void;
  onPractice: (mode: PracticeMode, queue: PracticeItem[], newQueue?: PracticeItem[]) => void;
  onSeeAll: () => void;
  onOpenAt: (repertoireId: string, epd: string) => void;
}) {
  const { t } = useTranslation();
  const [reps, setReps] = useState<RepertoireSummary[] | null>(null);
  const [progress, setProgress] = useState<Map<string, Progress>>(new Map());
  // Partidas recientes en las que te saliste tú del libro: cuántas y la última (calculado en el servidor).
  const [slipsPage, setSlipsPage] = useState<{ total: number; first?: StoredGame }>({ total: 0 });
  const [error, setError] = useState<string | null>(null);
  const { go, picker } = useOpenAt({ open: onOpenAt });

  const load = () => {
    // Con copia en el móvil se enseña al instante y lo nuevo entra por detrás.
    listRepertoires({ onFresh: setReps }).then(setReps).catch((e) => setError(e.message));
    loadProgress({ onFresh: setProgress }).then(setProgress).catch(() => {});
    const slips = (p: { total: number; rows: StoredGame[] }) => setSlipsPage({ total: p.total, first: p.rows[0] });
    gamesPage({ kind: 'mine', since: new Date(Date.now() - RECENT_DAYS * 864e5).toISOString() }, 0, 1, slips)
      .then(slips).catch(() => {});
  };
  useEffect(load, []);

  const due = (r: RepertoireSummary) => progress.get(r.id)?.due ?? 0;
  const totalDue = reps?.reduce((n, r) => n + due(r), 0) ?? 0;
  const withDue = reps?.filter((r) => due(r) > 0).sort((a, b) => due(b) - due(a)) ?? [];
  const withNew = reps?.filter((r) => unseenOf(r, progress.get(r.id)) > 0) ?? [];
  const totalNew = reps?.reduce((n, r) => n + unseenOf(r, progress.get(r.id)), 0) ?? 0;
  // Los 4 que tienes entre manos: más repasos pendientes, luego el último estudiado,
  // luego más jugadas aprendiendo y, si no, el último que cambiaste.
  const studied = (r: RepertoireSummary) => progress.get(r.id)?.studiedAt ?? '';
  const learning = (r: RepertoireSummary) => progress.get(r.id)?.learning ?? 0;
  const top = [...(reps ?? [])].sort((a, b) => due(b) - due(a) || studied(b).localeCompare(studied(a))
    || learning(b) - learning(a) || b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4);

  const slips = slipsPage.first ? [slipsPage.first] : [];
  const today = fecha(new Date(), { weekday: 'long', day: 'numeric', month: 'long' });
  const queue = (list: RepertoireSummary[]) => list.map((r) => ({ id: r.id, name: r.name }));

  const date = <p className="today-date">{today.charAt(0).toUpperCase() + today.slice(1)}</p>;
  if (reps && reps.length === 0)
    return (
      <div className="today">
        {date}
        <Welcome onCreated={(ids) => (ids.length === 1 ? onOpen(ids[0]) : load())} />
      </div>
    );

  return (
    <div className="today">
      {date}

      <section className="hero">
        {reps === null && !error ? <p>{t('comun.cargando')}</p> : (
          <>
            <div className="hero-main">
              {totalDue > 0 ? (
                <>
                  <span className="hero-num">{totalDue}</span>
                  <span className="hero-text">{t('hoy.porRepasar', { count: totalDue })}</span>
                </>
              ) : (
                <span className="hero-text big">{t('hoy.alDia')}</span>
              )}
            </div>
            {reps && reps.length > 0 && (
              <p className="hero-sub">
                {totalDue > 0 && t('hoy.enRepertorios', { count: withDue.length })}
                {totalDue > 0 && totalNew > 0 && ' · '}
                {totalNew > 0 && t('hoy.nuevas', { count: totalNew })}
              </p>
            )}
            <div className="hero-actions">
              <button className="hero-btn" disabled={totalDue === 0} onClick={() => onPractice('due', queue(withDue), queue(withNew))}><Icon name="play" />{t('hoy.practicarTodo')}</button>
              <button className="hero-btn ghost" disabled={totalNew === 0} onClick={() => onPractice('new', queue(withNew))}>{t('hoy.aprenderNuevas')}</button>
            </div>
          </>
        )}
      </section>

      {error && <p className="error">{error}</p>}

      {top.length > 0 && (
        <section className="today-section">
          <div className="today-head">
            <h2>{t('hoy.tusRepertorios')}</h2>
            <button className="link" onClick={onSeeAll}>{t('hoy.verTodos')}</button>
          </div>
          <div className="today-reps">
            {top.map((r) => {
              const p = progress.get(r.id);
              const unseen = unseenOf(r, p);
              const total = Math.max(1, (p?.learned ?? 0) + (p?.learning ?? 0) + unseen);
              return (
                <button key={r.id} className="today-rep" onClick={() => onOpen(r.id)}>
                  <span className="today-rep-head">
                    <span className={`badge ${r.color}`}>{t(`color.${r.color}`)}</span>
                    <span className="rep-name">{r.name}</span>
                    {due(r) > 0 && <span className="today-due">{t('progreso.porRepasar', { count: due(r) })}</span>}
                  </span>
                  <span className="rep-bar" aria-hidden="true">
                    <span className="learned" style={{ width: `${(100 * (p?.learned ?? 0)) / total}%` }} />
                    <span className="learning" style={{ width: `${(100 * (p?.learning ?? 0)) / total}%` }} />
                  </span>
                  <span className="rep-progress">{t('progreso.resumen', { aprendidas: t('progreso.aprendidas', { count: p?.learned ?? 0 }), learning: p?.learning ?? 0, unseen })}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {slips.length > 0 && slips[0].deviation && (
        <section className="today-section">
          <h2>{t('hoy.tusPartidas')}</h2>
          <div className="today-alert">
            <Icon name="alert" size={22} />
            <div>
              <strong>{t('hoy.teSaliste', { count: slipsPage.total })}</strong>{' '}
              {t(slips[0].opponent ? 'hoy.ultimaContra' : 'hoy.ultima', {
                opponent: slips[0].opponent, played: moveLabel(slips[0].deviation.ply, slips[0].deviation.played ?? ''),
                expected: slips[0].deviation.expected.map((m) => moveLabel(slips[0].deviation!.ply, m)).join(t('hoy.o')),
              })}{' '}
              {slips[0].user_color && <button className="link" onClick={() => void go('open', slips[0].deviation!.epd, slips[0].user_color!, slips[0].deviation!.repertoire_id)}>{t('hoy.verla')}</button>}
            </div>
          </div>
        </section>
      )}
      {picker}
    </div>
  );
}
