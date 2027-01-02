import { useTranslation } from 'react-i18next';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from './Icon';
import { FirstSteps } from './FirstSteps';
import { Mistakes } from './Mistakes';
import { HomeReps } from './HomeReps';
import { AddRepertoiresModal } from './RepertoireModals';
import { gamesPage, listAccounts, type Account } from '../lib/gamesStore';
import { loadSession, planToday, sessionKinds, sessionQueue, type Session } from '../lib/sesion';
import { useExitsFresh } from '../lib/useExitsFresh';
import { estadoInicial, leerEstado, pasosHechos, type EstadoInicio } from '../lib/inicio';
import { listRepertoires, loadProgress, type Progress, type RepertoireSummary } from '../lib/store';
import { onSettingsPulled, pullSettings, readSetting, saveSetting } from '../lib/settingsSync';
import { needsOnline, useOnline } from '../lib/useOnline';
import { fecha } from '../i18n';

export type PracticeMode = 'due' | 'new';
/** ask: en la sesión de hoy, las únicas posiciones (EPD) que se piden de ese repertorio. */
export interface PracticeItem { id: string; name: string; ask?: string[] }

const unseenOf = (r: RepertoireSummary, p?: Progress) => Math.max(0, r.moveCount - (p?.learned ?? 0) - (p?.learning ?? 0));

/**
 * Inicio: lo que toca hoy en todos los repertorios y, en una cuenta nueva, los primeros pasos.
 * Todo sale primero de la copia del dispositivo; lo nuevo entra por detrás.
 */
export function Today({ uid, onOpen, onTrain, onPractice, onGetMore, onConnect, onStats, onReps }: {
  uid: string;
  onOpen: (id: string) => void;
  /** Practicar desde una posición de un repertorio */
  onTrain: (id: string, epd: string) => void;
  onPractice: (mode: PracticeMode, queue: PracticeItem[], newQueue?: PracticeItem[]) => void;
  onGetMore: () => void;
  onConnect: () => void;
  onStats: () => void;
  onReps: () => void;
}) {
  const { t } = useTranslation();
  const online = useOnline();
  const [reps, setReps] = useState<RepertoireSummary[] | null>(null);
  const [progress, setProgress] = useState<Map<string, Progress> | null>(null);
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [games, setGames] = useState<number | null>(null);
  const [estado, setEstado] = useState<EstadoInicio | null>(() => leerEstado(readSetting('tabiya-inicio'), uid));
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // La sesión de hoy: undefined mientras se pide; null si no se puede (sin conexión): se repasa lo pendiente.
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  // Si el libro ha cambiado o hay partidas nuevas, se recalculan las salidas y se vuelve a pedir.
  const { tick } = useExitsFresh(online);
  useEffect(() => {
    let live = true;
    loadSession().then((s) => { if (live) setSession(s); }).catch(() => { if (live) setSession((s) => s ?? null); });
    return () => { live = false; };
  }, [tick, online]);

  const save = useCallback((next: EstadoInicio) => {
    setEstado(next);
    saveSetting('tabiya-inicio', JSON.stringify(next));
  }, []);

  const load = useCallback(() => {
    listRepertoires({ onFresh: setReps }).then(setReps).catch((e) => setError(e.message));
    loadProgress({ onFresh: setProgress }).then(setProgress).catch(() => setProgress(new Map()));
    listAccounts({ onFresh: setAccounts }).then(setAccounts).catch(() => undefined);
    gamesPage({}, 0, 1, (p) => setGames(p.total)).then((p) => setGames(p.total)).catch(() => undefined);
  }, []);
  useEffect(load, [load]);

  // Lo de la cuenta puede llegar después (p. ej. lista cerrada en otro dispositivo).
  useEffect(() => onSettingsPulled(() => {
    const saved = leerEstado(readSetting('tabiya-inicio'), uid);
    if (saved) setEstado(saved);
  }), [uid]);

  // Sin nada guardado: se decide una sola vez, con lo de la cuenta ya traído y datos al día.
  const undecided = !estado;
  useEffect(() => {
    if (!undecided || !online) return;
    let live = true;
    void (async () => {
      if (!(await pullSettings())) return;
      const saved = leerEstado(readSetting('tabiya-inicio'), uid);
      if (saved) { if (live) setEstado(saved); return; }
      const [r, p, a, g] = await Promise.all([listRepertoires(), loadProgress(), listAccounts(), gamesPage({}, 0, 1)]);
      if (live) save(estadoInicial({ reps: r, progress: p, accounts: a, games: g.total }, uid));
    })().catch(() => undefined); // sin datos no se decide: se intenta la próxima vez
    return () => { live = false; };
  }, [undecided, online, uid, save]);

  const done = reps && progress && accounts && games !== null && estado
    ? pasosHechos({ reps, progress, accounts, games }, estado.errores) : null;
  const allDone = !!done && done.every(Boolean);
  useEffect(() => { if (allDone && estado && !estado.cerrada) save({ ...estado, cerrada: true }); }, [allDone, estado, save]);
  const steps = done && estado && !estado.cerrada && !allDone ? done : null;

  const due = (r: RepertoireSummary) => progress?.get(r.id)?.due ?? 0;
  const totalDue = reps?.reduce((n, r) => n + due(r), 0) ?? 0;
  const withDue = reps?.filter((r) => due(r) > 0).sort((a, b) => due(b) - due(a)) ?? [];
  const withNew = reps?.filter((r) => unseenOf(r, progress?.get(r.id)) > 0) ?? [];
  const totalNew = reps?.reduce((n, r) => n + unseenOf(r, progress?.get(r.id)), 0) ?? 0;
  const queue = (list: RepertoireSummary[]) => list.map((r) => ({ id: r.id, name: r.name }));
  const practiceFirst = withNew.length ? () => onPractice('new', queue(withNew))
    : withDue.length ? () => onPractice('due', queue(withDue)) : undefined;

  const plan = session && online ? planToday(session) : undefined;
  const names = new Map((reps ?? []).map((r) => [r.id, r.name]));
  const start = () => onPractice('due', sessionQueue(plan!.items, names), queue(withNew));
  const learnButton = <button className="hero-btn ghost" disabled={totalNew === 0} onClick={() => onPractice('new', queue(withNew))}>{t('hoy.aprenderNuevas')}</button>;
  // Debajo de la tarjeta siempre hay algo: sin fallos que arreglar, tus repertorios.
  const myReps = reps && progress && (
    <HomeReps reps={reps} progress={progress} onSeeAll={onReps}
      onPick={(r, what) => (what === 'open' ? onOpen(r.id) : onPractice(what, queue([r])))} />
  );
  const today = fecha(new Date(), { weekday: 'long', day: 'numeric', month: 'long' });
  const empty = reps?.length === 0;
  const created = (ids: string[]) => (ids.length === 1 ? onOpen(ids[0]) : load());

  return (
    <div className="today">
      {!(empty && steps) && <p className="today-date">{today.charAt(0).toUpperCase() + today.slice(1)}</p>}

      {(reps === null || (reps.length > 0 && progress === null)) && !error && <p className="muted">{t('comun.cargando')}</p>}
      {error && <p className="error">{error}</p>}

      {reps && reps.length > 0 && progress && (session === undefined && online ? (
        <section className="hero" aria-busy="true"><span className="hero-text">{t('comun.cargando')}</span></section>
      ) : plan ? (
        <section className="hero">
          <div className="hero-main">
            {plan.state === 'go' ? (
              <>
                <span className="hero-num">{plan.items.length}</span>
                <span className="hero-text">{t('hoy.paraHoy', { count: plan.items.length })}</span>
              </>
            ) : (
              <span className="hero-text big">{t(plan.state === 'done' ? 'hoy.hecho' : 'hoy.alDia')}</span>
            )}
          </div>
          {plan.state === 'go' && (
            <p className="hero-sub">{sessionKinds(plan.items).map(([k, count]) => t(`hoy.tipo.${k}`, { count })).join(' · ')}</p>
          )}
          {plan.state === 'upToDate' && totalNew > 0 && <p className="hero-sub">{t('hoy.nuevas', { count: totalNew })}</p>}
          <div className="hero-actions">
            <button className="hero-btn" disabled={plan.state === 'upToDate'} onClick={start}>
              <Icon name="play" />{plan.state === 'done' ? t('hoy.otras', { count: plan.items.length }) : t('hoy.empezar')}
            </button>
            {learnButton}
          </div>
        </section>
      ) : (
        <section className="hero">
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
          <p className="hero-sub">
            {totalDue > 0 && t('hoy.enRepertorios', { count: withDue.length })}
            {totalDue > 0 && totalNew > 0 && ' · '}
            {totalNew > 0 && t('hoy.nuevas', { count: totalNew })}
          </p>
          <div className="hero-actions">
            <button className="hero-btn" disabled={totalDue === 0} onClick={() => onPractice('due', queue(withDue), queue(withNew))}><Icon name="play" />{t('hoy.practicar')}</button>
            {learnButton}
          </div>
        </section>
      ))}

      {steps && reps && (
        <FirstSteps done={steps} existingNames={reps.map((r) => r.name)} onCreated={created}
          onClose={() => save({ ...estado!, cerrada: true })}
          onPractice={practiceFirst} onConnect={onConnect} onSeeAll={onGetMore}
          onErrors={() => { save({ ...estado!, errores: true }); onStats(); }} />
      )}

      {/* Tus errores; si no hay ninguno que enseñar, tus repertorios: Inicio nunca queda vacío. */}
      {reps && reps.length > 0 && <Mistakes reps={reps} tick={tick} onTrain={onTrain} onSeeAll={onStats} none={myReps} />}

      {empty && !steps && (
        <section className="today-section">
          <p>{t('biblioteca.vacia')}</p>
          <div className="library-practice">
            <button className="primary with-ico" onClick={onGetMore}><Icon name="download" />{t('nav.conseguir')}</button>
            <button className="with-ico" disabled={!online} title={online ? undefined : needsOnline()} onClick={() => setAdding(true)}><Icon name="plus" />{t('biblioteca.anadir')}</button>
          </div>
        </section>
      )}
      {adding && (
        <AddRepertoiresModal existingNames={[]} onClose={() => setAdding(false)}
          onCreated={(ids) => { setAdding(false); created(ids); }} />
      )}
    </div>
  );
}
