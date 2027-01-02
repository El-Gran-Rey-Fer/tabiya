import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { RepasoProgreso } from './RepasoProgreso';
import { useGamesReviewProgress, usePositionsProgress } from '../lib/gamesStore';
import type { Repertoire } from '../lib/repertoire';
import { useExitsFresh } from '../lib/useExitsFresh';
import { EstudioPantalla } from './estx/EstudioPantalla';
import { PartidasPantalla } from './estx/PartidasPantalla';
import { Seg } from './estx/Primitives';
import type { PracticeItem, PracticeMode } from './Today';

type Tab = 'estudio' | 'partidas';
const TABS: Tab[] = ['partidas', 'estudio'];

/**
 * Estadísticas, en dos pantallas: Estudio (lo que dominas y retienes) y Partidas (cómo salen tus partidas de
 * tu libro). Dentro de un repertorio (`repertoire`) es lo mismo pero solo de ese repertorio. Todo el cálculo
 * está en el servidor; aquí solo se pintan los números que llegan.
 */
export function Stats({ repertoire, onTrainAt, onAnswerAt, onOpenRep, onPractice, onGoReps, onGoSettings }: {
  repertoire?: { id: string; rep: Repertoire };
  onTrainAt?: (repertoireId: string, epd: string) => void;
  onAnswerAt?: (repertoireId: string, epd: string, san: string) => void;
  onOpenRep?: (repertoireId: string) => void;
  onPractice?: (mode: PracticeMode, queue: PracticeItem[], newQueue?: PracticeItem[]) => void;
  onGoReps?: () => void;
  onGoSettings?: () => void;
}) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('partidas');
  const tabs = useRef<HTMLDivElement>(null);
  const fixed = repertoire?.id;
  const onGames = tab === 'partidas';
  const exits = useExitsFresh(onGames);
  const fill = usePositionsProgress();
  const review = useGamesReviewProgress();

  // Al abrir la pantalla se empieza arriba.
  useLayoutEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }); }, []);

  // Flechas, inicio y fin mueven la selección de pantalla (patrón de WAI-ARIA).
  const onKey = (e: KeyboardEvent) => {
    const i = TABS.indexOf(tab);
    const next = e.key === 'ArrowRight' ? (i + 1) % TABS.length : e.key === 'ArrowLeft' ? (i + TABS.length - 1) % TABS.length : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    setTab(TABS[next]);
    tabs.current?.querySelectorAll('button')[next]?.focus();
  };

  return (
    <section className={`estx${fixed ? '' : ' global-stats'}`}>
      <div className={fixed ? undefined : 'titulo'}>
        {!fixed && <h1>{t('estadisticas.titulo')}</h1>}
        <div ref={tabs} onKeyDown={onKey} style={{ display: 'flex' }}>
          <Seg className="tabs" label={t('estadisticas.pestanas')} value={tab} onChange={setTab}
            options={TABS.map((k) => ({ value: k, label: t(`est.pestana.${k}`) }))} />
        </div>
      </div>
      {onGames && fill.running && <p className="estado">{t('partidas.preparando', { done: fill.done, total: fill.total })}</p>}
      {onGames && <p className="estado" role="status">{exits.busy ? (exits.progress && exits.progress.total > exits.progress.done ? t('estadisticas.actualizandoSalidasProgreso', exits.progress) : t('estadisticas.actualizandoSalidas')) : ''}</p>}
      {onGames && <RepasoProgreso review={review} />}
      {onGames && fill.error && <p className="error">{fill.error}</p>}
      {onGames && exits.error && !exits.busy && (
        <p className="error" role="alert">{exits.error} <button type="button" className="link" onClick={exits.recheck}>{t('estadisticas.reintentarSalidas')}</button></p>
      )}
      {tab === 'estudio'
        ? <EstudioPantalla fixedId={fixed} onPractice={onPractice} onGoReps={onGoReps} />
        : <PartidasPantalla fixed={repertoire} onTrainAt={onTrainAt} onAnswerAt={onAnswerAt} onOpenRep={onOpenRep} onGoSettings={onGoSettings} exitsTick={exits.tick} />}
    </section>
  );
}
