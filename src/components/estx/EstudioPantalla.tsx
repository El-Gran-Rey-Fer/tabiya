import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { numero } from '../../i18n';
import { Hueco, Nada, Pocos, Seg, SinDatos, Sw, Vacio } from './Primitives';
import { EvoBlock, type EvoSeries } from './Evo';
import {
  MIN_REPASOS_EVOLUCION, seriesOf, studyBranches, studyEvolution, studyOverview, type Period, type StudyCounts, type StudyRep,
} from '../../lib/estadisticasApi';
import { useLoad } from '../../lib/useLoad';
import type { Color } from '../../lib/repertoire';
import type { PracticeItem, PracticeMode } from '../Today';

const pct = (learned: number, total: number) => (total > 0 ? Math.round((100 * learned) / total) : 0);
const BRANCHES_SHOWN = 8;

/**
 * Pantalla Estudio: cuánto dominas y cuánto retienes, lo de hoy, cada repertorio, tu evolución y cada rama.
 * Los números salen del servidor (study_overview, study_evolution y study_branches).
 */
export function EstudioPantalla({ fixedId, onPractice, onGoReps }: {
  /** Dentro de un repertorio: solo ese */
  fixedId?: string;
  onPractice?: (mode: PracticeMode, queue: PracticeItem[], newQueue?: PracticeItem[]) => void;
  onGoReps?: () => void;
}) {
  const { t } = useTranslation();
  const overview = useLoad('est-over', studyOverview);
  const [side, setSide] = useState<Color>('white');
  const [period, setPeriod] = useState<Period>('month');
  const [sel, setSel] = useState('global');
  const [allBranches, setAllBranches] = useState(false);
  const fixedRep = fixedId ? overview.data?.reps.find((r) => r.id === fixedId) : undefined;
  const sideNow: Color = fixedRep?.color ?? side;
  const evo = useLoad(`est-evo:${period}`, () => studyEvolution(period));
  const branches = useLoad(`est-br:${sideNow}`, () => studyBranches(sideNow));

  const reps = useMemo(() => (overview.data?.reps ?? []).filter((r) => (fixedId ? r.id === fixedId : r.color === sideNow)), [overview.data, fixedId, sideNow]);
  const head: StudyCounts | undefined = fixedRep ?? overview.data?.global;
  const queue = (list: StudyRep[]): PracticeItem[] => list.map((r) => ({ id: r.id, name: r.name }));

  if (overview.loading) return <div className="estx-body" style={{ display: 'flex', flexDirection: 'column', gap: 28 }}><Hueco h={170} /><Hueco h={260} /><Hueco h={300} /></div>;
  if (overview.error || !overview.data || !head) return <SinDatos onRetry={overview.retry} />;
  if (overview.data.global.total === 0) return <Vacio title={t('est.sinJugadas')} action={t('est.crearRepertorio')} onAction={onGoReps} />;

  const all = overview.data.reps;
  const dom = pct(head.learned, head.total);
  const withDue = all.filter((r) => r.due > 0).sort((a, b) => b.due - a.due);
  const withNew = all.filter((r) => r.new > 0);

  // Evolución: Global y los repertorios del color (o solo el de dentro).
  const series: EvoSeries[] = [
    ...(fixedId ? [] : [{ id: 'global', name: t('est.global'), ...seriesOf(evo.data ?? [], null) }]),
    ...reps.map((r) => ({ id: r.id, name: r.name, ...seriesOf(evo.data ?? [], r.id) })),
  ];
  const mainId = fixedId ?? sel;
  const selected = series.some((s) => s.id === mainId) ? mainId : series[0]?.id ?? '';
  const globalEvo = evo.data ? seriesOf(evo.data, fixedId ?? null) : undefined;
  const repasos = globalEvo ? globalEvo.games.reduce((n, g) => n + g, 0) : 0;
  const enough = !!globalEvo && repasos >= MIN_REPASOS_EVOLUCION;
  const first = globalEvo ? globalEvo.keys.findIndex((_, i) => (globalEvo.games[i] ?? 0) > 0 || (globalEvo.a[i] ?? 0) > 0) : -1;
  const trimmed = series.map((s) => (first > 0 ? { ...s, keys: s.keys.slice(first), a: s.a.slice(first), b: s.b.slice(first) } : s));

  const rows = (branches.data ?? []).filter((b) => (fixedId ? b.rep === fixedId : true));
  const shown = allBranches ? rows : rows.slice(0, BRANCHES_SHOWN);

  return (
    <>
      <section aria-label={t('est.resumen')}>
        <div className="kpis" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div className="card kpi main"><span className="num">{dom}%</span><span className="lab">{t('est.dominado')}</span></div>
          <div className="card kpi"><span className="num">{head.ret_pct === null ? '–' : `${head.ret_pct}%`}</span><span className="lab">{t('est.retencion')}</span></div>
        </div>
        <div className="card hoy">
          <div className="big">
            <div><span className="num">{numero(head.due)}</span><span className="lab">{t('est.porRepasar')}</span></div>
            <div><span className="num">{numero(head.new)}</span><span className="lab">{t('est.nuevas')}</span></div>
          </div>
          {onPractice && (head.due > 0 || head.new === 0
            ? <button type="button" className="btn" disabled={head.due === 0} onClick={() => onPractice('due', queue(fixedId ? withDue.filter((r) => r.id === fixedId) : withDue), queue(fixedId ? withNew.filter((r) => r.id === fixedId) : withNew))}>{t('est.repasarHoy')}</button>
            : <button type="button" className="btn" onClick={() => onPractice('new', queue(fixedId ? withNew.filter((r) => r.id === fixedId) : withNew))}>{t('est.aprenderNuevas')}</button>)}
        </div>
      </section>

      <section aria-labelledby="h-erep">
        <div className="head">
          <h2 id="h-erep">{t('est.porRepertorio')}</h2>
          {!fixedId && <Seg label={t('est.color')} value={side} onChange={(v) => { setSide(v); setSel('global'); }} options={[{ value: 'white', label: t('color.white') }, { value: 'black', label: t('color.black') }]} />}
        </div>
        <div className="reps">
          {reps.map((r) => (
            <article key={r.id} className="card rep">
              <div className="rep-top"><span className="rep-name"><Sw color={r.color} />{r.name}</span><span className="muted small">{t('est.jugadas', { count: r.total })}</span></div>
              <div className="rep-pts"><span className="num">{pct(r.learned, r.total)}%</span><span className="muted small">{t('est.dominadoMin')}</span></div>
              <div className="seg3" role="img" aria-label={t('est.barraAria', { a: r.learned, l: r.learning, n: r.new })}>
                <span className="a" style={{ flex: r.learned }} /><span className="l" style={{ flex: r.learning }} /><span className="n" style={{ flex: r.new }} />
              </div>
              <div className="pr">
                <span>{t('est.retencion')}</span>
                <span className="t"><span style={{ width: `${r.ret_pct ?? 0}%`, background: 'var(--chart)' }} /></span>
                <b>{r.ret_pct === null ? '–' : `${r.ret_pct}%`}</b>
              </div>
            </article>
          ))}
        </div>
        <div className="leg3"><span><i className="a" />{t('est.aprendidas')}</span><span><i className="l" />{t('est.aprendiendo')}</span><span><i className="n" />{t('est.sinEmpezar')}</span></div>
      </section>

      {evo.loading ? <Hueco h={420} /> : evo.error || !evo.data ? <SinDatos onRetry={evo.retry} /> : !enough ? (
        <section aria-labelledby="h-ee">
          <div className="head"><h2 id="h-ee">{t('est.tuDominio')}</h2></div>
          <Pocos text={t('est.faltanDatos')} done={repasos} of={MIN_REPASOS_EVOLUCION} count={t('est.deRepasos', { done: repasos, of: MIN_REPASOS_EVOLUCION })} />
        </section>
      ) : (
        <EvoBlock id="ee" title={t('est.tuDominio')} nameA={t('est.dominado')} nameB={t('est.retencion')} period={period} onPeriod={setPeriod}
          series={trimmed} selected={selected} onSelect={setSel} hideList={!!fixedId} />
      )}

      <section aria-labelledby="h-erama">
        <h2 id="h-erama">{t('est.porRama')}</h2>
        {branches.loading ? <Hueco h={200} /> : branches.error || !branches.data ? <SinDatos onRetry={branches.retry} /> : rows.length === 0 ? <Nada text={t('est.sinRamas')} /> : (
          <div className="card list" style={{ gap: 16 }}>
            {shown.map((b) => (
              <div key={`${b.rep}|${b.epd}`} className="op">
                <span className="nm"><Sw color={sideNow} />{b.name ?? b.rep_name}</span>
                <span className="cnt">{t('est.pctDominado', { pct: pct(b.learned, b.total) })}</span>
                <div className="wdl" role="img" aria-label={t('est.barraAria', { a: b.learned, l: b.learning, n: b.new })}>
                  <span className="a" style={{ flex: b.learned }}>{b.learned || ''}</span>
                  <span className="l" style={{ flex: b.learning }}>{b.learning || ''}</span>
                  <span className="n" style={{ flex: b.new }}>{b.new || ''}</span>
                </div>
              </div>
            ))}
            {rows.length > BRANCHES_SHOWN && (
              <button type="button" className="btn alt" onClick={() => setAllBranches((v) => !v)} aria-expanded={allBranches}>{allBranches ? t('est.verMenos') : t('est.verTodas', { count: rows.length })}</button>
            )}
          </div>
        )}
      </section>
    </>
  );
}
