import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Hueco, Pocos, Seg, SinDatos, Vacio } from './Primitives';
import { EvoBlock, type EvoSeries } from './Evo';
import { Fugas } from './Fugas';
import { Cabecera, Ramas, RepTitulo, Repertorios } from './Reps';
import {
  MIN_PARTIDAS_EVOLUCION, gamesEvolution, gamesLeaks, gamesOverview, gamesSummary, seriesOf,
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
 * Pantalla de partidas (Estadísticas): cómo acaba el libro, dónde pierdes puntos, tus repertorios (o las ramas
 * de uno) y evolución. El filtro de color de arriba manda sobre todos los bloques.
 */
export function PartidasPantalla({ fixed, onTrainAt, onAnswerAt, onOpenRep, onGoSettings, exitsTick }: {
  /** Dentro de un repertorio: solo ese */
  fixed?: { id: string; rep: Repertoire };
  onTrainAt?: (repertoireId: string, epd: string) => void;
  /** Abrir el árbol en esa posición, con la jugada del rival puesta, para elegir respuesta */
  onAnswerAt?: (repertoireId: string, epd: string, san: string) => void;
  /** Abrir las estadísticas de un repertorio */
  onOpenRep?: (repertoireId: string) => void;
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
  const color: Color | undefined = fixedId ? undefined : side === 'all' ? undefined : side;
  const reps = useMemo(() => (over.data?.reps ?? []).filter((r) => (fixedId ? r.id === fixedId : !color || r.color === color)), [over.data, fixedId, color]);

  const turn1 = !over.loading;
  const summary = useLoad(`par-sum:${color ?? ''}:${fixedId ?? ''}`, () => loadWithRetry(() => gamesSummary(color, fixedId)), exitsTick, turn1);
  const turn2 = turn1 && !summary.loading;
  const leaks = useLoad(`par-fugas:${color ?? ''}:${fixedId ?? ''}`, () => loadWithRetry(() => gamesLeaks(color, fixedId)), exitsTick, turn2);
  const turn3 = turn2 && !leaks.loading;
  const evo = useLoad(`par-evo:${period}`, () => loadWithRetry(() => gamesEvolution(period)), exitsTick, turn3);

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

  const mine = fixedId ? summary.data?.reps.find((r) => r.id === fixedId) : undefined;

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

      {mine && <RepTitulo rep={mine} />}

      <section aria-label={t('est.resumen')}>
        {summary.loading ? <Hueco h={190} /> : !summary.data ? <SinDatos onRetry={summary.retry} /> : <Cabecera total={summary.data.total} recent={summary.data.recent} />}
      </section>

      <section aria-labelledby="h-fugas">
        <h2 id="h-fugas">{t('est.fugas.titulo')}</h2>
        {leaks.loading ? <Hueco h={200} /> : leaks.error || !leaks.data ? <BloqueError onRetry={leaks.retry} /> : (
          <Fugas leaks={leaks.data} onPractice={practice} onAnswer={answer} />
        )}
        {picker}
      </section>

      {!fixedId && summary.data && summary.data.reps.length > 0 && (
        <Repertorios reps={summary.data.reps} total={summary.data.total.games} onOpen={(id) => onOpenRep?.(id)} />
      )}
      {!fixedId && summary.loading && <Hueco h={300} />}

      {fixedId && summary.data && <Ramas branches={summary.data.branches} />}

      {evo.loading ? <Hueco h={420} /> : evo.error || !evo.data ? <BloqueError onRetry={evo.retry} /> : !enough ? (
        <section aria-labelledby="h-ss">
          <div className="head"><h2 id="h-ss">{t('est.tuEvolucion')}</h2></div>
          <Pocos text={t('est.faltanDatos')} done={evoGames} of={MIN_PARTIDAS_EVOLUCION} count={t('est.dePartidas', { done: evoGames, of: MIN_PARTIDAS_EVOLUCION })} />
        </section>
      ) : (
        <EvoBlock id="ss" title={t('est.tuEvolucion')} nameA={t('est.aciertos')} nameB={t('est.coberturaCorta')} period={period} onPeriod={setPeriod}
          series={trimmed} selected={selected} onSelect={setSel} hideList={!!fixedId} />
      )}
    </>
  );
}
