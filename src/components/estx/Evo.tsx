import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Seg } from './Primitives';
import { delta, filled, periodLabel, type Period } from '../../lib/estadisticasApi';

const MINUS = '−';
const sgn = (n: number) => `${n >= 0 ? '+' : MINUS}${Math.abs(Math.round(n))}`;

export interface EvoSeries { id: string; name: string; keys: string[]; a: (number | null)[]; b: (number | null)[] }

const W_MIN = 280;
const H = 230;
const PAD = { l: 36, r: 46, t: 14, b: 26 };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(W_MIN);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setW(Math.max(W_MIN, Math.round(el.clientWidth)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Gráfica de la maqueta: línea principal con área, segunda línea discontinua y el último valor a la derecha. */
export function EvoChart({ keys, a, b, period, label }: { keys: string[]; a: (number | null)[]; b: (number | null)[]; period: Period; label: string }) {
  const [ref, W] = useWidth();
  const all = [...filled(a), ...filled(b)];
  const lo = Math.max(0, Math.floor((Math.min(...all) - 3) / 10) * 10);
  const hi = Math.min(100, Math.ceil((Math.max(...all) + 3) / 10) * 10);
  const x = (i: number) => PAD.l + (i * (W - PAD.l - PAD.r)) / Math.max(1, keys.length - 1);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo || 1)) * (H - PAD.t - PAD.b);
  const pts = (v: (number | null)[]) => v.flatMap((val, i) => (val === null ? [] : [{ i, x: x(i), y: y(val), v: val }]));
  const pa = pts(a);
  const pb = pts(b);
  const line = (p: { x: number; y: number }[]) => p.map((q, i) => `${i ? 'L' : 'M'}${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(' ');
  const base = H - PAD.b;
  const ticks: number[] = [];
  for (let v = lo; v <= hi; v += 10) ticks.push(v);
  const lastA = pa[pa.length - 1];
  const lastB = pb[pb.length - 1];
  let ly = lastA?.y ?? 0;
  let ey = lastB?.y ?? 0;
  if (lastA && lastB && Math.abs(lastA.y - lastB.y) < 14) {
    if (lastA.y <= lastB.y) { ly = lastA.y - 7; ey = lastB.y + 9; } else { ly = lastA.y + 9; ey = lastB.y - 7; }
  }
  return (
    <div className="chart-wrap" ref={ref}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="var(--line)" />
            <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end">{v}%</text>
          </g>
        ))}
        {pa.length > 1 && <path d={`${line(pa)} L${lastA.x} ${base} L${pa[0].x} ${base} Z`} fill="var(--chart)" opacity=".14" />}
        {pb.length > 1 && <path d={line(pb)} fill="none" stroke="var(--title)" strokeWidth="2.5" strokeDasharray="6 5" strokeLinecap="round" />}
        {pa.length > 1 && <path d={line(pa)} fill="none" stroke="var(--chart)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />}
        {pa.map((q, i) => (
          <g key={q.i}>
            <circle cx={q.x} cy={q.y} r={i === pa.length - 1 ? 5 : 3} fill="var(--chart)" />
            {i === pa.length - 1 && <circle cx={q.x} cy={q.y} r={9} fill="var(--chart)" opacity=".2" />}
          </g>
        ))}
        {keys.map((k, i) => <text key={k} x={x(i)} y={H - 8} textAnchor="middle">{periodLabel(k, period)}</text>)}
        {lastA && <text className="endl" x={W - PAD.r + 8} y={ly + 4} style={{ fill: 'var(--chart)' }}>{Math.round(lastA.v)}%</text>}
        {lastB && <text className="endl" x={W - PAD.r + 8} y={ey + 4} style={{ fill: 'var(--title)' }}>{Math.round(lastB.v)}%</text>}
      </svg>
    </div>
  );
}

/** Línea pequeña de una serie con su variación, para la lista de abajo. */
function Spark({ a }: { a: (number | null)[] }) {
  const f = filled(a);
  if (f.length < 2) return <svg width="84" height="30" viewBox="0 0 84 30" aria-hidden="true" />;
  const lo = Math.min(...f) - 1;
  const hi = Math.max(...f) + 1;
  const pts = a.flatMap((v, i) => (v === null ? [] : [[3 + (i * 78) / Math.max(1, a.length - 1), 4 + (1 - (v - lo) / (hi - lo)) * 22]]));
  const col = f[f.length - 1] - f[0] >= 0 ? 'var(--chart)' : 'var(--bad)';
  const last = pts[pts.length - 1];
  return (
    <svg width="84" height="30" viewBox="0 0 84 30" aria-hidden="true">
      <path d={pts.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' ')} fill="none" stroke={col} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r="3" fill={col} />
    </svg>
  );
}

/**
 * Bloque "Tu dominio" / "Tu evolución": selector de periodo, gráfica de la serie elegida y una línea pequeña por
 * serie (Global y cada repertorio) para cambiar de una a otra.
 */
export function EvoBlock({ id, title, nameA, nameB, period, onPeriod, series, selected, onSelect, hideList, extra }: {
  id: string; title: string; nameA: string; nameB: string; period: Period; onPeriod: (p: Period) => void;
  series: EvoSeries[]; selected: string; onSelect: (id: string) => void; hideList?: boolean; extra?: ReactNode;
}) {
  const { t } = useTranslation();
  const sel = series.find((s) => s.id === selected) ?? series[0];
  const shown = sel && filled(sel.a).length >= 1 ? sel : undefined;
  const d = shown ? delta(shown.a) : null;
  const firstKey = shown ? shown.keys[shown.a.findIndex((v) => v !== null)] : undefined;
  const lastVal = shown ? filled(shown.a).pop() : undefined;
  return (
    <section aria-labelledby={`h-${id}`}>
      <div className="head">
        <h2 id={`h-${id}`}>{title}</h2>
        <Seg label={t('est.periodo')} value={period} onChange={onPeriod} options={[{ value: 'month', label: t('est.mes') }, { value: 'quarter', label: t('est.trimestre') }]} />
      </div>
      <div className="card">
        <div className="head" style={{ marginBottom: 6 }}>
          <b>{sel?.name}</b>
          {lastVal !== undefined && (
            <span className="num" style={{ fontSize: '1.4rem' }}>
              {Math.round(lastVal)}%{' '}
              {d !== null && firstKey && <span className={d >= 0 ? 'pos' : 'neg'} style={{ fontSize: '.9rem', fontFamily: 'var(--font)' }}>{t('est.desde', { delta: sgn(d), desde: periodLabel(firstKey, period) })}</span>}
            </span>
          )}
        </div>
        {shown ? <EvoChart keys={shown.keys} a={shown.a} b={shown.b} period={period} label={title} />
          : <p className="muted small" style={{ margin: '12px 0' }}>{t('est.sinPuntos')}</p>}
        <div className="legend"><span><i />{nameA}</span><span><i className="l2" />{nameB}</span></div>
        {extra}
      </div>
      {!hideList && (
        <div className="spark-list">
          {series.map((s) => {
            const dl = delta(s.a);
            return (
              <button key={s.id} type="button" className="spark" aria-pressed={s.id === sel?.id} onClick={() => onSelect(s.id)}>
                <span className="nm">{s.name}</span>
                <Spark a={s.a} />
                <span className={`v ${dl === null ? 'muted' : dl >= 0 ? 'pos' : 'neg'}`}>{dl === null ? '–' : sgn(dl)}</span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
