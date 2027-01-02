import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { numero } from '../../i18n';
import { Hueco, Nada, Seg, Sw, SinDatos, Vacio } from './Primitives';
import { EvoBlock, type EvoSeries } from './Evo';
import { Lado, Tablero } from './Reps';
import {
  aprendidasPorMes, repKeys, studyBranches, studyHead, studyMonths, studyOverview, type StudyCounts, type StudyRep,
} from '../../lib/estadisticasApi';
import { useLoad } from '../../lib/useLoad';
import type { Color } from '../../lib/repertoire';

type Side = 'all' | Color;
const pct = (learned: number, total: number) => (total > 0 ? Math.round((100 * learned) / total) : 0);
const BRANCHES_SHOWN = 8;
/** Cuántas fichas se ven antes de "Ver los N". */
const VISIBLES = 3;

/** Primero lo que más toca repasar. */
export const porRepaso = (reps: StudyRep[]) => [...reps].sort((a, b) => b.due - a.due || b.total - a.total || a.name.localeCompare(b.name, 'es'));

function Barra({ c }: { c: StudyCounts }) {
  const { t } = useTranslation();
  return (
    <span className="seg3" role="img" aria-label={t('est.barraAria', { a: c.learned, l: c.learning, n: c.new })}>
      <span className="a" style={{ flex: c.learned }} /><span className="l" style={{ flex: c.learning }} /><span className="n" style={{ flex: c.new }} />
    </span>
  );
}

/**
 * Pantalla Estudio: jugadas aprendidas y aciertos al repasar, cada repertorio (o las ramas de uno) y las
 * aprendidas mes a mes. El filtro de color de arriba manda sobre todos los bloques.
 */
export function EstudioPantalla({ fixedId, onGoReps }: {
  /** Dentro de un repertorio: solo ese */
  fixedId?: string;
  onGoReps?: () => void;
}) {
  const { t } = useTranslation();
  const [side, setSide] = useState<Side>('all');
  const [showAll, setShowAll] = useState(false);
  const [allBranches, setAllBranches] = useState(false);
  const color: Color | undefined = fixedId || side === 'all' ? undefined : side;
  const overview = useLoad('est-over', studyOverview);
  const colorHead = useLoad(`est-head:${color ?? ''}`, () => (color ? studyHead(color) : Promise.resolve(undefined)));
  const keys = useLoad('est-claves', repKeys);
  const months = useLoad(`est-mes:${color ?? ''}`, () => studyMonths(color));
  const fixedRep = fixedId ? overview.data?.reps.find((r) => r.id === fixedId) : undefined;
  const branches = useLoad(`est-br:${fixedRep?.color ?? ''}`, () => (fixedRep ? studyBranches(fixedRep.color) : Promise.resolve([])));

  if (overview.loading) return <div className="estx-body" style={{ display: 'flex', flexDirection: 'column', gap: 28 }}><Hueco h={170} /><Hueco h={260} /><Hueco h={300} /></div>;
  if (overview.error || !overview.data) return <SinDatos onRetry={overview.retry} />;
  if (overview.data.global.total === 0) return <Vacio title={t('est.sinJugadas')} action={t('est.crearRepertorio')} onAction={onGoReps} />;

  const head = fixedId ? fixedRep : color ? colorHead.data : overview.data.global;
  const reps = porRepaso(overview.data.reps.filter((r) => !color || r.color === color));

  const m = months.data;
  const series: EvoSeries[] = !m ? [] : fixedId
    ? [{ id: fixedId, name: '', values: aprendidasPorMes(m, fixedId) }]
    : [
      { id: 'all', name: t('est.evo.todos'), values: aprendidasPorMes(m, null) },
      ...reps.map((r) => ({ id: r.id, name: r.name, values: aprendidasPorMes(m, r.id) })),
    ];

  const rows = (branches.data ?? []).filter((b) => b.rep === fixedId);
  const shown = allBranches ? rows : rows.slice(0, BRANCHES_SHOWN);

  return (
    <>
      {!fixedId && (
        <div className="filtro">
          <Seg label={t('est.color')} value={side} onChange={setSide}
            options={[{ value: 'all', label: t('est.todas') }, { value: 'white', label: t('color.white') }, { value: 'black', label: t('color.black') }]} />
        </div>
      )}

      <section aria-label={t('est.resumen')}>
        {!head ? (colorHead.error ? <SinDatos onRetry={colorHead.retry} /> : <Hueco h={170} />) : (
          <div className="card aprendido">
            <p><span className="num grande">{numero(head.learned)}</span> <b>{t('est.estudio.deAprendidas', { total: numero(head.total), count: head.total })}</b></p>
            {head.ret_pct !== null && <p><span className="num medio">{head.ret_pct}%</span> {t('est.estudio.aciertosRepaso')}</p>}
            <Barra c={head} />
            <div className="leg3"><span><i className="a" />{t('est.aprendidas')}</span><span><i className="l" />{t('est.aprendiendo')}</span><span><i className="n" />{t('est.sinEmpezar')}</span></div>
          </div>
        )}
      </section>

      {!fixedId && reps.length > 0 && (
        <section aria-labelledby="h-erep">
          <h2 id="h-erep">{t('est.reps.titulo')}</h2>
          <div className="fichas">
            {(showAll ? reps : reps.slice(0, VISIBLES)).map((r) => (
              <article key={r.id} className="card ficha">
                <Tablero epd={keys.data?.[r.id] ?? ''} color={r.color} />
                <span className="datos">
                  <span className="nombre">{r.name}</span>
                  <Lado color={r.color} />
                  <span className="small">{t('est.estudio.de', { a: numero(r.learned), total: numero(r.total) })}</span>
                  {r.ret_pct !== null && <span className="small">{t('est.estudio.aciertos', { pct: r.ret_pct })}</span>}
                </span>
                <Barra c={r} />
              </article>
            ))}
          </div>
          {reps.length > VISIBLES && (
            <button type="button" className="enlace" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
              {showAll ? t('est.verMenos') : t('est.reps.ver', { count: reps.length })}
            </button>
          )}
        </section>
      )}

      {months.loading ? <Hueco h={300} /> : months.error || !m ? <SinDatos onRetry={months.retry} /> : (
        <EvoBlock id="ee" title={t('est.estudio.porMes')} keys={m.keys} series={series} unit="" empty={t('est.faltanDatos')} />
      )}

      {fixedRep && (
        <section aria-labelledby="h-erama">
          <h2 id="h-erama">{t('est.porRama')}</h2>
          {branches.loading ? <Hueco h={200} /> : branches.error || !branches.data ? <SinDatos onRetry={branches.retry} /> : rows.length === 0 ? <Nada text={t('est.sinRamas')} /> : (
            <div className="card list" style={{ gap: 16 }}>
              {shown.map((b) => (
                <div key={`${b.rep}|${b.epd}`} className="op">
                  <span className="nm"><Sw color={fixedRep.color} />{b.name ?? b.rep_name}</span>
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
      )}
    </>
  );
}
