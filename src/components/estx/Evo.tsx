import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { monthLabel } from '../../lib/estadisticasApi';

export interface EvoSeries { id: string; name: string; values: (number | null)[] }

const W_MIN = 280;
const H = 200;
const PAD = { l: 38, r: 84, t: 14, b: 26 };
const COLORS = ['var(--chart)', 'var(--title)'];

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

/** Los límites del eje: los % ajustados a las decenas; los números, desde 0. */
export function ejes(values: number[], unit: '%' | ''): [number, number] {
  const max = values.length ? Math.max(...values) : 0;
  if (unit === '%') {
    const min = values.length ? Math.min(...values) : 0;
    const lo = Math.max(0, Math.floor((min - 5) / 10) * 10);
    const hi = Math.min(100, Math.ceil((max + 5) / 10) * 10);
    return [lo, hi];
  }
  if (max <= 4) return [0, 4];
  const step = 10 ** Math.floor(Math.log10(max));
  const hi = Math.ceil(max / step) * step;
  return [0, hi % 2 ? hi + step : hi];
}

/** Una o dos líneas por mes, con el último valor y su nombre a la derecha. Un mes sin dato no lleva punto. */
function Chart({ keys, lines, unit, label }: { keys: string[]; lines: (EvoSeries & { color: string })[]; unit: '%' | ''; label: string }) {
  const [ref, W] = useWidth();
  const [lo, hi] = ejes(lines.flatMap((l) => l.values.filter((v): v is number => v !== null)), unit);
  const x = (i: number) => PAD.l + (i * (W - PAD.l - PAD.r)) / Math.max(1, keys.length - 1);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo || 1)) * (H - PAD.t - PAD.b);
  const drawn = lines.map((l) => {
    const pts = l.values.flatMap((v, i) => (v === null ? [] : [{ x: x(i), y: y(v), v }]));
    return { ...l, pts, last: pts[pts.length - 1] };
  });
  // Si los dos finales casi coinciden, las etiquetas se separan.
  const [a, b] = drawn;
  const shift = [0, 0];
  if (a?.last && b?.last && Math.abs(a.last.y - b.last.y) < 30) {
    const d = (30 - Math.abs(a.last.y - b.last.y)) / 2;
    const up = a.last.y <= b.last.y ? 0 : 1;
    shift[up] = -d; shift[1 - up] = d;
  }
  return (
    <div className="chart-wrap" ref={ref}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {[lo, (lo + hi) / 2, hi].map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="var(--line)" />
            <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end">{v}{unit}</text>
          </g>
        ))}
        {keys.map((k, i) => <text key={k} x={x(i)} y={H - 6} textAnchor="middle">{monthLabel(k)}</text>)}
        {drawn.map((l, n) => (
          <g key={l.id}>
            <path d={l.pts.map((q, i) => `${i ? 'L' : 'M'}${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(' ')} fill="none" stroke={l.color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
            {l.pts.map((q, i) => <circle key={q.x} cx={q.x} cy={q.y} r={i === l.pts.length - 1 ? 5 : 3} fill={l.color} />)}
            {l.last && (
              <>
                <text className="endl" x={l.last.x + 10} y={l.last.y + shift[n] + 1} style={{ fill: l.color }}>{l.last.v}{unit}</text>
                <text x={l.last.x + 10} y={l.last.y + shift[n] + 14} style={{ fill: l.color }}>{l.name.length > 11 ? `${l.name.slice(0, 10)}…` : l.name}</text>
              </>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

/**
 * Bloque de evolución por mes con dos desplegables: la serie (la primera, "Todos") y otra para comparar.
 * Con una sola serie (dentro de un repertorio) no hay desplegables.
 */
export function EvoBlock({ id, title, keys, series, unit, empty }: {
  id: string; title: string; keys: string[]; series: EvoSeries[]; unit: '%' | ''; empty: string;
}) {
  const { t } = useTranslation();
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const a = series.find((s) => s.id === first) ?? series[0];
  const b = series.find((s) => s.id === second && s.id !== a?.id);
  const lines = [a, b].flatMap((s, i) => (s ? [{ ...s, color: COLORS[i] }] : []));
  const pick = (value: string, color: string | undefined, label: string, onChange: (v: string) => void, options: { id: string; name: string }[]) => (
    <label className="des">
      {color && <i style={{ background: color }} />}
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </label>
  );
  const hasData = lines.some((l) => l.values.some((v) => v !== null));
  return (
    <section aria-labelledby={`h-${id}`}>
      <h2 id={`h-${id}`}>{title}</h2>
      <div className="card">
        {series.length > 1 && (
          <div className="chips">
            {pick(a?.id ?? '', COLORS[0], t('est.evo.serie'), setFirst, series)}
            {pick(b?.id ?? '', b ? COLORS[1] : undefined, t('est.evo.comparar'), setSecond,
              [{ id: '', name: t('est.evo.comparar') }, ...series.filter((s) => s.id !== a?.id)])}
          </div>
        )}
        {hasData ? <Chart keys={keys} lines={lines} unit={unit} label={title} /> : <p className="muted small" style={{ margin: '8px 0' }}>{empty}</p>}
      </div>
    </section>
  );
}
