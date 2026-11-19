import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { moveLabel } from './Games';
import { listGames, type StoredGame } from '../lib/gamesStore';
import { listRepertoires, loadProgress, type Progress, type RepertoireSummary } from '../lib/store';
import type { Color } from '../lib/repertoire';

export type PracticeMode = 'due' | 'new';
export interface PracticeItem { id: string; name: string }

const COLOR_LABEL: Record<Color, string> = { white: 'Blancas', black: 'Negras' };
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
  const [reps, setReps] = useState<RepertoireSummary[] | null>(null);
  const [progress, setProgress] = useState<Map<string, Progress>>(new Map());
  const [games, setGames] = useState<StoredGame[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listRepertoires().then(setReps).catch((e) => setError(e.message));
    loadProgress().then(setProgress).catch(() => {});
    listGames().then(setGames).catch(() => {});
  }, []);

  const due = (r: RepertoireSummary) => progress.get(r.id)?.due ?? 0;
  const totalDue = reps?.reduce((n, r) => n + due(r), 0) ?? 0;
  const withDue = reps?.filter((r) => due(r) > 0).sort((a, b) => due(b) - due(a)) ?? [];
  const withNew = reps?.filter((r) => unseenOf(r, progress.get(r.id)) > 0) ?? [];
  const totalNew = reps?.reduce((n, r) => n + unseenOf(r, progress.get(r.id)), 0) ?? 0;
  const top = [...(reps ?? [])].sort((a, b) => due(b) - due(a) || b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4);

  // Partidas recientes en las que te saliste tú del libro.
  const since = Date.now() - RECENT_DAYS * 864e5;
  const slips = games.filter((g) => g.deviation?.kind === 'mine' && new Date(g.played_ts ?? g.played_at ?? 0).getTime() >= since);
  const today = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  const queue = (list: RepertoireSummary[]) => list.map((r) => ({ id: r.id, name: r.name }));

  return (
    <div className="today">
      <p className="today-date">{today.charAt(0).toUpperCase() + today.slice(1)}</p>

      <section className="hero">
        {reps === null && !error ? <p>Cargando…</p> : (
          <>
            <div className="hero-main">
              {totalDue > 0 ? (
                <>
                  <span className="hero-num">{totalDue}</span>
                  <span className="hero-text">{totalDue === 1 ? 'posición por repasar hoy' : 'posiciones por repasar hoy'}</span>
                </>
              ) : (
                <span className="hero-text big">{reps && reps.length ? 'Lo tienes todo al día' : 'Empieza creando tu primer repertorio'}</span>
              )}
            </div>
            {reps && reps.length > 0 && (
              <p className="hero-sub">
                {totalDue > 0 && `En ${withDue.length} ${withDue.length === 1 ? 'repertorio' : 'repertorios'}`}
                {totalDue > 0 && totalNew > 0 && ' · '}
                {totalNew > 0 && `${totalNew} ${totalNew === 1 ? 'jugada nueva' : 'jugadas nuevas'} por aprender`}
              </p>
            )}
            <div className="hero-actions">
              {reps && reps.length === 0 ? (
                <button className="hero-btn" onClick={onSeeAll}><Icon name="plus" />Crear repertorio</button>
              ) : (
                <>
                  <button className="hero-btn" disabled={totalDue === 0} onClick={() => onPractice('due', queue(withDue), queue(withNew))}><Icon name="play" />Practicar todo</button>
                  <button className="hero-btn ghost" disabled={totalNew === 0} onClick={() => onPractice('new', queue(withNew))}>Aprender nuevas</button>
                </>
              )}
            </div>
          </>
        )}
      </section>

      {error && <p className="error">{error}</p>}

      {top.length > 0 && (
        <section className="today-section">
          <div className="today-head">
            <h2>Tus repertorios</h2>
            <button className="link" onClick={onSeeAll}>Ver todos</button>
          </div>
          <div className="today-reps">
            {top.map((r) => {
              const p = progress.get(r.id);
              const unseen = unseenOf(r, p);
              const total = Math.max(1, (p?.learned ?? 0) + (p?.learning ?? 0) + unseen);
              return (
                <button key={r.id} className="today-rep" onClick={() => onOpen(r.id)}>
                  <span className="today-rep-head">
                    <span className={`badge ${r.color}`}>{COLOR_LABEL[r.color]}</span>
                    <span className="rep-name">{r.name}</span>
                    {due(r) > 0 && <span className="today-due">{due(r)} por repasar</span>}
                  </span>
                  <span className="rep-bar" aria-hidden="true">
                    <span className="learned" style={{ width: `${(100 * (p?.learned ?? 0)) / total}%` }} />
                    <span className="learning" style={{ width: `${(100 * (p?.learning ?? 0)) / total}%` }} />
                  </span>
                  <span className="rep-progress">{p?.learned ?? 0} aprendidas · {p?.learning ?? 0} aprendiendo · {unseen} sin ver</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {slips.length > 0 && slips[0].deviation && (
        <section className="today-section">
          <h2>Tus partidas</h2>
          <div className="today-alert">
            <Icon name="alert" size={22} />
            <div>
              <strong>Te saliste del libro en {slips.length} {slips.length === 1 ? 'partida' : 'partidas'} del último mes.</strong>{' '}
              En la última{slips[0].opponent ? `, contra ${slips[0].opponent}` : ''}, jugaste {moveLabel(slips[0].deviation.ply, slips[0].deviation.played ?? '')} y
              tu libro dice {slips[0].deviation.expected.map((m) => moveLabel(slips[0].deviation!.ply, m)).join(' o ')}.{' '}
              <button className="link" onClick={() => onOpenAt(slips[0].deviation!.repertoire_id, slips[0].deviation!.epd)}>Verla en el repertorio</button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
