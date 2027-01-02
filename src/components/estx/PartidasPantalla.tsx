import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Hueco, Seg, SinDatos, Vacio } from './Primitives';
import { EvoBlock, type EvoSeries } from './Evo';
import { Fugas } from './Fugas';
import { Cabecera, Ramas, RepTitulo, Repertorios } from './Reps';
import {
  gamesLeaks, gamesMonths, gamesOverview, gamesSummary, sinSalirte,
  type Leak,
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
  const color: Color | undefined = fixedId ? undefined : side === 'all' ? undefined : side;

  const turn1 = !over.loading;
  const summary = useLoad(`par-sum:${color ?? ''}:${fixedId ?? ''}`, () => loadWithRetry(() => gamesSummary(color, fixedId)), exitsTick, turn1);
  const turn2 = turn1 && !summary.loading;
  const leaks = useLoad(`par-fugas:${color ?? ''}:${fixedId ?? ''}`, () => loadWithRetry(() => gamesLeaks(color, fixedId)), exitsTick, turn2);
  const turn3 = turn2 && !leaks.loading;
  const evo = useLoad(`par-mes:${color ?? ''}`, () => loadWithRetry(() => gamesMonths(color)), exitsTick, turn3);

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

  const months = evo.data;
  const series: EvoSeries[] = !months ? [] : fixedId
    ? [{ id: fixedId, name: '', values: sinSalirte(months, fixedId) }]
    : [
      { id: 'all', name: t('est.evo.todos'), values: sinSalirte(months, null) },
      ...(summary.data?.reps ?? []).map((r) => ({ id: r.id, name: r.name, values: sinSalirte(months, r.id) })),
    ];

  return (
    <>
      {!fixedId && (
        <div className="filtro">
          <Seg label={t('est.color')} value={side} onChange={setSide}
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

      {evo.loading ? <Hueco h={300} /> : evo.error || !evo.data ? <BloqueError onRetry={evo.retry} /> : (
        <EvoBlock id="ss" title={t('est.evo.sinSalirte')} keys={evo.data.keys} series={series} unit="%" empty={t('est.faltanDatos')} />
      )}
    </>
  );
}
