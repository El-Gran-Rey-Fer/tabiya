import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { numero } from '../../i18n';
import { Hueco, Nada, Pocos, Seg, SinDatos, Sw, Vacio } from './Primitives';
import { EvoBlock, type EvoSeries } from './Evo';
import { Fugas } from './Fugas';
import {
  MIN_PARTIDAS_EVOLUCION, MIN_PARTIDAS_PANTALLA, gamesByBranch, gamesEvolution, gamesHead, gamesLeaks, gamesOverview, seriesOf,
  type Leak, type Period,
} from '../../lib/estadisticasApi';
import { useLoad } from '../../lib/useLoad';
import { loadWithRetry } from '../../lib/loadRetry';
import { useOpenAt } from '../PickRepertoire';
import type { Color, Repertoire } from '../../lib/repertoire';

type Side = 'all' | Color;

/** Un bloque que no ha cargado: dice que falló y ofrece reintentar solo ese bloque. */
function BloqueError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="card empty" role="alert" style={{ padding: '20px 16px' }}>
      <span className="muted">{t('est.noCargaBloque')}</span>
      <button type="button" className="btn alt" onClick={onRetry}>{t('est.reintentar')}</button>
    </div>
  );
}

/**
 * Pantalla de partidas (Estadísticas): aciertos en libro, cobertura y hasta dónde llegas; dónde pierdes puntos,
 * por repertorio y evolución. El filtro de color de arriba manda sobre todos los bloques.
 */
export function PartidasPantalla({ fixed, onTrainAt, onAnswerAt, onGoSettings, exitsTick }: {
  /** Dentro de un repertorio: solo ese */
  fixed?: { id: string; rep: Repertoire };
  onTrainAt?: (repertoireId: string, epd: string) => void;
  /** Abrir el árbol en esa posición, con la jugada del rival puesta, para elegir respuesta */
  onAnswerAt?: (repertoireId: string, epd: string, san: string) => void;
  onGoSettings?: () => void;
  /** Sube cuando las salidas del libro se han recalculado */
  exitsTick: number;
}) {
  const { t } = useTranslation();
  const fixedId = fixed?.id;
  // Las cargas van de una en una: primero el resumen; cada bloque sigue cuando termina el anterior.
  const over = useLoad('par-over', () => loadWithRetry(gamesOverview), exitsTick);
  const [side, setSide] = useState<Side>('all');
  const [period, setPeriod] = useState<Period>('month');
  const [sel, setSel] = useState('global');
  const fixedRep = fixedId ? over.data?.reps.find((r) => r.id === fixedId) : undefined;
  const color: Color | undefined = fixedId ? undefined : side === 'all' ? undefined : side;
  const reps = useMemo(() => (over.data?.reps ?? []).filter((r) => (fixedId ? r.id === fixedId : !color || r.color === color)), [over.data, fixedId, color]);

  const turn1 = !over.loading;
  const colorHead = useLoad(`par-head:${color ?? ''}`, () => loadWithRetry(() => gamesHead(color!)), exitsTick, turn1 && !!color);
  const turn2 = turn1 && (!color || !colorHead.loading);
  const leaks = useLoad(`par-fugas:${color ?? ''}:${fixedId ?? ''}`, () => loadWithRetry(() => gamesLeaks(color, fixedId)), exitsTick, turn2);
  const turn3 = turn2 && !leaks.loading;
  const evo = useLoad(`par-evo:${period}`, () => loadWithRetry(() => gamesEvolution(period)), exitsTick, turn3);
  const turn4 = turn3 && !evo.loading;
  // Por rama solo dentro de un repertorio.
  const branchColor = fixedRep?.color ?? fixed?.rep.color ?? 'white';
  const branches = useLoad(`par-br:${branchColor}`, () => loadWithRetry(() => gamesByBranch(branchColor)), exitsTick, !!fixedId && turn4);

  // Sin repertorio: se elige cuál de los que tienen la posición (y la jugada del rival viaja aparte).
  const answerSan = useRef('');
  const { go, picker } = useOpenAt({
    open: (id, epd) => onAnswerAt?.(id, epd, answerSan.current),
    train: (id, epd) => onTrainAt?.(id, epd),
  });
  const practice = (l: Leak) => (l.rep ? onTrainAt?.(l.rep, l.epd) : void go('train', l.epd, l.color));
  const answer = (l: Leak) => {
    answerSan.current = l.played;
    if (l.rep) onAnswerAt?.(l.rep, l.epd, l.played);
    else void go('open', l.epd, l.color);
  };

  if (over.data && over.data.total_games === 0) return <Vacio title={t('est.sinPartidas')} action={t('est.importarPartidas')} onAction={onGoSettings} />;

  const head = over.data ? (fixedRep ?? (color ? colorHead.data : over.data.global)) : undefined;
  const few = (head?.games ?? 0) < MIN_PARTIDAS_PANTALLA;
  const val = (v: number | null, suffix = '') => (v === null ? '–' : `${numero(v)}${suffix}`);
  const lleFmt = (v: number | null) => (v === null ? '–' : numero(Math.round(v)));

  const series: EvoSeries[] = [
    ...(fixedId || color ? [] : [{ id: 'global', name: t('est.global'), ...seriesOf(evo.data ?? [], null) }]),
    ...reps.map((r) => ({ id: r.id, name: r.name, ...seriesOf(evo.data ?? [], r.id) })),
  ];
  const mainId = fixedId ?? sel;
  const selected = series.some((s) => s.id === mainId) ? mainId : series[0]?.id ?? '';
  // Con un color, la serie que manda es la del repertorio de ese color con más partidas.
  const evoRep = fixedId ?? (color ? [...reps].sort((a, b) => b.games - a.games)[0]?.id ?? '' : null);
  const evoKeys = evo.data ? seriesOf(evo.data, evoRep) : undefined;
  const evoGames = evoKeys ? evoKeys.games.reduce((n, g) => n + g, 0) : 0;
  const firstIdx = evoKeys ? evoKeys.games.findIndex((g) => g > 0) : -1;
  const trimmed = series.map((s) => (firstIdx > 0 ? { ...s, keys: s.keys.slice(firstIdx), a: s.a.slice(firstIdx), b: s.b.slice(firstIdx) } : s));
  const enough = evoGames >= MIN_PARTIDAS_EVOLUCION && trimmed.some((s) => s.a.filter((v) => v !== null).length >= 2);

  return (
    <>
      {!fixedId && (
        <div className="filtro">
          <Seg label={t('est.color')} value={side} onChange={(v) => { setSide(v); setSel('global'); }}
            options={[{ value: 'all', label: t('est.todas') }, { value: 'white', label: t('color.white') }, { value: 'black', label: t('color.black') }]} />
        </div>
      )}

      <section aria-label={t('est.resumen')}>
        {over.loading || (color && colorHead.loading) ? <Hueco h={110} /> : !head ? <SinDatos onRetry={color ? colorHead.retry : over.retry} /> : (
          <>
            <div className="kpis">
              <div className="card kpi main"><span className="num">{val(head.ac_pct, '%')}</span><span className="lab">{t('est.aciertos')}</span></div>
              <div className="card kpi"><span className="num">{val(head.cob_pct, '%')}</span><span className="lab">{t('est.cobertura')}</span></div>
              <div className="card kpi"><span className="num">{lleFmt(head.lle)}</span><span className="lab">{t('est.hastaDonde')}</span><span className="muted small">{t('est.jugadaMedia')}</span></div>
            </div>
            {few && <span className="chip" style={{ alignSelf: 'flex-start', margin: 0 }}>{t('est.nPartidas', { count: head.games })}</span>}
          </>
        )}
      </section>

      <section aria-labelledby="h-fugas">
        <h2 id="h-fugas">{t('est.fugas.titulo')}</h2>
        {leaks.loading ? <Hueco h={200} /> : leaks.error || !leaks.data ? <BloqueError onRetry={leaks.retry} /> : (
          <Fugas leaks={leaks.data} onPractice={practice} onAnswer={answer} />
        )}
        {picker}
      </section>

      {!fixedId && (
        <section aria-labelledby="h-srep">
          <h2 id="h-srep">{t('est.porRepertorio')}</h2>
          <div className="reps">
            {reps.map((r) => (
              <article key={r.id} className="card rep">
                <div className="rep-top"><span className="rep-name"><Sw color={r.color} />{r.name}</span><span className="muted small">{t('est.nPartidasMin', { count: r.games })}</span></div>
                <div className="stat3">
                  <div><span className="num">{val(r.ac_pct, '%')}</span><span className="lab">{t('est.aciertos')}</span></div>
                  <div><span className="num">{val(r.cob_pct, '%')}</span><span className="lab">{t('est.coberturaCorta')}</span></div>
                  <div><span className="num">{lleFmt(r.lle)}</span><span className="lab">{t('est.hastaDonde')}</span></div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {evo.loading ? <Hueco h={420} /> : evo.error || !evo.data ? <BloqueError onRetry={evo.retry} /> : !enough ? (
        <section aria-labelledby="h-ss">
          <div className="head"><h2 id="h-ss">{t('est.tuEvolucion')}</h2></div>
          <Pocos text={t('est.faltanDatos')} done={evoGames} of={MIN_PARTIDAS_EVOLUCION} count={t('est.dePartidas', { done: evoGames, of: MIN_PARTIDAS_EVOLUCION })} />
        </section>
      ) : (
        <EvoBlock id="ss" title={t('est.tuEvolucion')} nameA={t('est.aciertos')} nameB={t('est.coberturaCorta')} period={period} onPeriod={setPeriod}
          series={trimmed} selected={selected} onSelect={setSel} hideList={!!fixedId} />
      )}

      {fixedId && (
        <section aria-labelledby="h-ape">
          <h2 id="h-ape">{t('est.porRama')}</h2>
          {branches.loading ? <Hueco h={200} /> : branches.error || !branches.data ? <BloqueError onRetry={branches.retry} /> : (() => {
            const rows = branches.data.filter((b) => b.rep === fixedId);
            return rows.length === 0 ? <Nada text={t('est.sinRamasPartidas')} /> : (
              <div className="card list" style={{ gap: 14 }}>
                {rows.map((b) => (
                  <div key={`${b.rep}|${b.epd}`}>
                    <div className="row2">
                      <span className="nm"><Sw color={branchColor} />{b.name ?? b.rep_name}</span>
                      <span className="t" role="img" aria-label={t('est.aciertosAria', { pct: b.ac_pct ?? 0 })}><span style={{ width: `${b.ac_pct ?? 0}%` }} /></span>
                      <b>{b.ac_pct === null ? '–' : `${b.ac_pct}%`}</b>
                    </div>
                    <div className="muted small">{t('est.nPartidasMin', { count: b.games })}</div>
                  </div>
                ))}
              </div>
            );
          })()}
        </section>
      )}
    </>
  );
}
