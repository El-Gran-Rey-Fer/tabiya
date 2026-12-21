import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { numero } from '../../i18n';
import { Hueco, Nada, Pocos, Seg, SinDatos, Sw, Vacio } from './Primitives';
import { EvoBlock, type EvoSeries } from './Evo';
import { HeatTreeView } from './HeatTreeView';
import {
  MIN_PARTIDAS_EVOLUCION, MIN_PARTIDAS_PANTALLA, gamesByBranch, gamesEvolution, gamesGaps, gamesHeat, gamesOverview, gamesToStudy, seriesOf,
  type GapRow, type Period,
} from '../../lib/estadisticasApi';
import { useLoad } from '../../lib/useLoad';
import { loadWithRetry } from '../../lib/loadRetry';
import { useTrees, type TreeEntry } from '../../lib/useTrees';
import { heatMax, heatTree } from '../../lib/heatTree';
import { gapMove } from '../../lib/gapMove';
import { lineText } from '../../lib/tree';
import { addMoves } from '../../lib/store';
import { moveLabel } from '../Cuentas';
import { fmtSan } from '../../lib/notation';
import type { Color, Repertoire } from '../../lib/repertoire';

const DEPTH_MAX_MIN = 8;

type Item =
  | { type: 'mine' | 'gap'; rep: string; repName: string; epd: string; ply: number; san: string; cost: number }
  | { type: 'study'; rep: string; repName: string; epd: string; ply: undefined; san: string; cost: number };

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
 * Pantalla de partidas (Estadísticas): aciertos en libro, cobertura de lo que te juegan y hasta dónde llegas;
 * por repertorio, evolución, qué estudiar, jugadas del rival sin cubrir, árbol de calor y por rama.
 */
export function PartidasPantalla({ fixed, onTrainAt, onGoSettings, onBookChanged, exitsTick }: {
  /** Dentro de un repertorio: solo ese */
  fixed?: { id: string; rep: Repertoire };
  onTrainAt?: (repertoireId: string, epd: string) => void;
  onGoSettings?: () => void;
  /** Se ha añadido una jugada al libro: hay que recalcular las salidas */
  onBookChanged?: () => void;
  /** Sube cuando las salidas del libro se han recalculado */
  exitsTick: number;
}) {
  const { t } = useTranslation();
  const fixedId = fixed?.id;
  // Las cargas van de una en una: primero el resumen; cada bloque sigue cuando termina el anterior.
  // El árbol de calor solo se pide cuando su bloque entra en pantalla.
  const over = useLoad('par-over', () => loadWithRetry(gamesOverview), exitsTick);
  const [side, setSide] = useState<Color>('white');
  const [period, setPeriod] = useState<Period>('month');
  const [sel, setSel] = useState('global');
  const [treeRep, setTreeRep] = useState<string | undefined>();
  // Sin IntersectionObserver (navegadores muy antiguos) el árbol se pide al instante.
  const [treeSeen, setTreeSeen] = useState(() => typeof IntersectionObserver === 'undefined');
  const treeRef = useRef<HTMLElement>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [addError, setAddError] = useState<string | null>(null);
  const fixedRep = fixedId ? over.data?.reps.find((r) => r.id === fixedId) : undefined;
  const sideNow: Color = fixedRep?.color ?? fixed?.rep.color ?? side;
  const reps = useMemo(() => (over.data?.reps ?? []).filter((r) => (fixedId ? r.id === fixedId : r.color === sideNow)), [over.data, fixedId, sideNow]);
  const heatRep = fixedId ?? (reps.some((r) => r.id === treeRep) ? treeRep : [...reps].sort((a, b) => b.games - a.games)[0]?.id);

  const turn1 = !over.loading;
  const evo = useLoad(`par-evo:${period}`, () => loadWithRetry(() => gamesEvolution(period)), exitsTick, turn1);
  const turn2 = turn1 && !evo.loading;
  const study = useLoad(`par-est:${sideNow}:${fixedId ?? ''}`, () => loadWithRetry(() => gamesToStudy(sideNow, fixedId)), exitsTick, turn2);
  const turn3 = turn2 && !study.loading;
  const gaps = useLoad(`par-gap:${sideNow}:${fixedId ?? ''}`, () => loadWithRetry(() => gamesGaps(sideNow, fixedId)), exitsTick, turn3);
  const turn4 = turn3 && !gaps.loading;
  const branches = useLoad(`par-br:${sideNow}`, () => loadWithRetry(() => gamesByBranch(sideNow)), exitsTick, turn4);
  const heat = useLoad(`par-heat:${heatRep ?? ''}`, () => loadWithRetry(() => gamesHeat(heatRep!)), exitsTick, !!heatRep && treeSeen);

  useEffect(() => {
    if (treeSeen) return;
    const el = treeRef.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setTreeSeen(true); io.disconnect(); }
    }, { rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, [treeSeen]);

  const ids = useMemo(() => [...new Set([
    ...(study.data?.games ?? []).map((x) => x.rep), ...(study.data?.study ?? []).map((x) => x.rep), ...(gaps.data ?? []).map((x) => x.rep), ...(heatRep ? [heatRep] : []),
  ].filter(Boolean))], [study.data, gaps.data, heatRep]);
  const trees = useTrees(ids, fixed);
  const entry = (id: string): TreeEntry | undefined => trees.get(id);
  const lineTo = (id: string, epd: string, ply: number | undefined, san: string) => {
    const e = entry(id);
    const node = e?.tree.canonical.get(epd);
    const prefix = e && node !== undefined && node !== '' ? `${lineText(e.tree, node)} ` : '';
    const nPly = ply ?? (e && node !== undefined ? (e.tree.byId.get(node)?.ply ?? 0) + 1 : undefined);
    return `${prefix}${nPly === undefined ? fmtSan(san) : moveLabel(nPly, san)}`.trim();
  };

  const addGap = async (g: { rep: string; epd: string; played: string }, key: string) => {
    const move = gapMove(g.epd, g.played);
    if (!move) { setAddError(t('est.noSePudoAnadir')); return; }
    setAddError(null);
    try {
      await addMoves(g.rep, [move], entry(g.rep)?.rep);
      setAdded((s) => new Set(s).add(key));
      onBookChanged?.();
    } catch (e) {
      setAddError(e instanceof Error ? e.message : String(e));
    }
  };

  if (over.data && over.data.total_games === 0) return <Vacio title={t('est.sinPartidas')} action={t('est.importarPartidas')} onAction={onGoSettings} />;

  const head = over.data ? (fixedRep ?? over.data.global) : undefined;
  const few = (head?.games ?? 0) < MIN_PARTIDAS_PANTALLA;
  const val = (v: number | null, suffix = '') => (v === null ? '–' : `${numero(v)}${suffix}`);
  const lleFmt = (v: number | null) => (v === null ? '–' : numero(Math.round(v)));

  const series: EvoSeries[] = [
    ...(fixedId ? [] : [{ id: 'global', name: t('est.global'), ...seriesOf(evo.data ?? [], null) }]),
    ...reps.map((r) => ({ id: r.id, name: r.name, ...seriesOf(evo.data ?? [], r.id) })),
  ];
  const mainId = fixedId ?? sel;
  const selected = series.some((s) => s.id === mainId) ? mainId : series[0]?.id ?? '';
  const evoGames = evo.data ? seriesOf(evo.data, fixedId ?? null).games.reduce((n, g) => n + g, 0) : 0;
  const evoKeys = evo.data ? seriesOf(evo.data, fixedId ?? null) : undefined;
  const firstIdx = evoKeys ? evoKeys.games.findIndex((g) => g > 0) : -1;
  const trimmed = series.map((s) => (firstIdx > 0 ? { ...s, keys: s.keys.slice(firstIdx), a: s.a.slice(firstIdx), b: s.b.slice(firstIdx) } : s));
  const enough = evoGames >= MIN_PARTIDAS_EVOLUCION && trimmed.some((s) => s.a.filter((v) => v !== null).length >= 2);

  const depthMax = Math.max(DEPTH_MAX_MIN, ...reps.map((r) => Math.ceil(Math.max(r.dep ?? 0, r.lle ?? 0))));

  const items: Item[] = study.data ? [
    ...study.data.games.map((x): Item => ({ type: x.kind, rep: x.rep, repName: x.rep_name, epd: x.epd, ply: x.ply, san: x.played, cost: x.games })),
    ...study.data.study.map((x): Item => ({ type: 'study', rep: x.rep, repName: x.rep_name, epd: x.epd, ply: undefined, san: x.san, cost: x.failures })),
  ].sort((a, b) => b.cost - a.cost).slice(0, 4) : [];

  const tree = heatRep ? entry(heatRep) : undefined;
  const heatNodes = tree && heat.data ? heatTree(tree.tree, heat.data.nodes, few ? 1 : Infinity) : [];
  const treeLabel = (id: string) => reps.find((r) => r.id === id)?.name ?? '';

  const gapKey = (g: GapRow) => `${g.rep}|${g.epd}|${g.played}`;

  return (
    <>
      <section aria-label={t('est.resumen')}>
        {over.loading ? <Hueco h={110} /> : !head ? <SinDatos onRetry={over.retry} /> : (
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

      {!fixedId && (
        <section aria-labelledby="h-srep">
          <div className="head">
            <h2 id="h-srep">{t('est.porRepertorio')}</h2>
            <Seg label={t('est.color')} value={side} onChange={(v) => { setSide(v); setSel('global'); setTreeRep(undefined); }} options={[{ value: 'white', label: t('color.white') }, { value: 'black', label: t('color.black') }]} />
          </div>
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

      <section aria-labelledby="h-ep">
        <h2 id="h-ep">{t('est.hastaDonde')}</h2>
        <div className="card list" style={{ gap: 14 }}>
          {reps.map((r) => (
            <div key={r.id} className="depth">
              <div className="dr">
                <span style={{ fontWeight: 600 }}><Sw color={r.color} />{r.name}</span>
                {r.lle === null || r.dep === null ? <span className="muted">{t('est.sinSalidas')}</span> : <span className="muted">{t('est.jugadaDe', { lle: Math.round(r.lle), dep: Math.round(r.dep) })}</span>}
              </div>
              {r.lle !== null && r.dep !== null && (
                <div className="dtr" role="img" aria-label={t('est.jugadaDe', { lle: Math.round(r.lle), dep: Math.round(r.dep) })}>
                  <span className="cub" style={{ width: `${Math.min(100, (r.dep / depthMax) * 100)}%` }} />
                  <span className="lle" style={{ width: `${Math.min(100, (r.lle / depthMax) * 100)}%` }} />
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="leg3"><span><i style={{ background: 'var(--chart)' }} />{t('est.llegas')}</span><span><i style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent)' }} />{t('est.cubreLibro')}</span></div>
      </section>

      <section aria-labelledby="h-fug">
        <h2 id="h-fug">{t('est.paraEstudiar')}</h2>
        {study.loading ? <Hueco h={150} /> : study.error || !study.data ? <BloqueError onRetry={study.retry} /> : items.length === 0 ? <Nada text={t('est.nadaQueEstudiar')} /> : (
          <div className="list">
            {items.map((it, i) => {
              const key = `${it.rep}|${it.epd}|${it.san}`;
              const isGap = it.type === 'gap';
              const on = added.has(key);
              return (
                <article key={`${it.type}|${key}`} className="card leak">
                  <span className="rank" aria-hidden="true">{i + 1}</span>
                  <div>
                    <div className="nm">{it.repName}</div>
                    <div className="ln">{lineTo(it.rep, it.epd, it.ply, it.san)}</div>
                    <span className="chip">{t(`est.tipo.${it.type}`)}</span>
                  </div>
                  <div className="leak-act">
                    <span className="cost">{t('est.veces', { count: it.cost })}</span>
                    {isGap
                      ? <button type="button" className="btn alt" aria-pressed={on} disabled={on} onClick={() => void addGap({ rep: it.rep, epd: it.epd, played: it.san }, key)}>{on ? t('est.anadida') : t('est.anadir')}</button>
                      : <button type="button" className="btn" disabled={!onTrainAt} onClick={() => onTrainAt?.(it.rep, it.epd)}>{t('est.estudiar')}</button>}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section aria-labelledby="h-gap">
        <h2 id="h-gap">{t('est.sinCubrir')}</h2>
        {gaps.loading ? <Hueco h={150} /> : gaps.error || !gaps.data ? <BloqueError onRetry={gaps.retry} /> : gaps.data.length === 0 ? <Nada text={t('est.sinHuecos')} /> : (
          <div className="list">
            {gaps.data.map((g) => {
              const key = gapKey(g);
              const on = added.has(key);
              const max = Math.max(...gaps.data!.map((x) => x.games));
              const e = entry(g.rep);
              const node = e?.tree.canonical.get(g.epd);
              const where = e && node !== undefined && node !== '' ? lineText(e.tree, node) : '';
              return (
                <article key={key} className="card gap">
                  <div>
                    <div className="pos-l">{g.rep_name}{where ? ` · ${where}` : ''}</div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 2 }}>
                      <span className="mv">{moveLabel(g.ply, g.played)}</span><span className="muted small">{t('est.veces', { count: g.games })}</span>
                    </div>
                    <div className="fbar" aria-hidden="true"><span style={{ width: `${Math.round((g.games / max) * 100)}%` }} /></div>
                  </div>
                  <button type="button" className="btn alt" aria-pressed={on} disabled={on} onClick={() => void addGap(g, key)}>{on ? t('est.anadida') : t('est.anadir')}</button>
                </article>
              );
            })}
          </div>
        )}
        {addError && <p className="error" role="alert">{addError}</p>}
      </section>

      <section aria-labelledby="h-tree" ref={treeRef}>
        <div className="head">
          <h2 id="h-tree">{t('est.arbol')}</h2>
          {!fixedId && reps.length > 1 && (
            <div className="seg" role="group" aria-label={t('est.repertorio')} style={{ overflowX: 'auto' }}>
              {reps.map((r) => <button key={r.id} type="button" aria-pressed={r.id === heatRep} onClick={() => setTreeRep(r.id)} style={{ whiteSpace: 'nowrap' }}>{r.name}</button>)}
            </div>
          )}
        </div>
        <div className="scale"><span>{t('est.fallasPoco')}</span><span className="g" aria-hidden="true" /><span>{t('est.fallasMucho')}</span></div>
        {!heatRep ? <Nada text={t('est.sinRepertorios')} /> : heat.loading || (!tree && !heat.error) ? <Hueco h={220} /> : heat.error || !heat.data ? <BloqueError onRetry={heat.retry} /> : (
          <div className="card" style={{ padding: 8 }}>
            <div className="muted small" style={{ padding: '2px 6px 6px' }}>{treeLabel(heatRep) || fixed?.id}</div>
            {heatNodes.length === 0 ? <p className="muted small" style={{ padding: '6px' }}>{t('est.arbolVacio')}</p> : <HeatTreeView nodes={heatNodes} max={heatMax(heatNodes)} />}
          </div>
        )}
      </section>

      <section aria-labelledby="h-ape">
        <h2 id="h-ape">{t('est.porRama')}</h2>
        {branches.loading ? <Hueco h={200} /> : branches.error || !branches.data ? <BloqueError onRetry={branches.retry} /> : (() => {
          const rows = branches.data.filter((b) => (fixedId ? b.rep === fixedId : true));
          return rows.length === 0 ? <Nada text={t('est.sinRamasPartidas')} /> : (
            <div className="card list" style={{ gap: 14 }}>
              {rows.map((b) => (
                <div key={`${b.rep}|${b.epd}`}>
                  <div className="row2">
                    <span className="nm"><Sw color={sideNow} />{b.name ?? b.rep_name}</span>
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
    </>
  );
}
