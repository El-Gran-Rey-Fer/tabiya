import { useTranslation } from 'react-i18next';
import { useState } from 'react';

export interface Pt { label: string; value: number | undefined; n: number }

/**
 * Gráfico de línea pequeño, una sola serie: un valor por periodo.
 * Un gráfico por medida (nunca dos escalas en el mismo): ver Estadísticas.
 */
export function ProgressChart({ title, hint, points, unit = '', max, leyenda }: {
  title: string; hint?: string; points: Pt[]; unit?: string; max?: number; leyenda?: string;
}) {
  const { t } = useTranslation();
  const [hover, setHover] = useState<number | null>(null);
  const W = 320, H = 170, L = 34, R = 12, T = 14, B = 26;
  const vals = points.map((p) => p.value).filter((v): v is number => v !== undefined);
  const top = max ?? Math.max(1, Math.ceil(Math.max(...vals, 0) * 1.15));
  const x = (i: number) => L + (points.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (points.length - 1));
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const ticks = [0, top / 2, top].map((v) => Math.round(v * 10) / 10);
  const path = points.map((p, i) => (p.value === undefined ? null : `${x(i)},${y(p.value)}`)).filter(Boolean).join(' ');
  // Etiquetas del eje x: no más de 6 para que no choquen.
  const every = Math.ceil(points.length / 6);
  const lastIdx = points.map((p) => p.value !== undefined).lastIndexOf(true);
  const h = hover !== null ? points[hover] : null;

  return (
    <figure className="pchart">
      <figcaption><strong>{title}</strong>{hint && <> <span className="muted">{hint}</span></>}</figcaption>
      <div className="pchart-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${title}: ${points.map((p) => `${p.label} ${p.value ?? t('comun.sinDato')}${unit}`).join(', ')}`}
          onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className={t === top / 2 ? 'pchart-grid pchart-grid-mitad' : 'pchart-grid'} />
              <text x={L - 6} y={y(t)} dy="0.32em" textAnchor="end" className="pchart-axis">{t}</text>
            </g>
          ))}
          {points.map((p, i) => (i % every === 0 || i === points.length - 1) && (
            <text key={p.label} x={x(i)} y={H - 8} textAnchor="middle" className="pchart-axis">{p.label}</text>
          ))}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} className="pchart-cross" />}
          <polyline points={path} className="pchart-line" />
          {points.map((p, i) => p.value !== undefined && (
            <circle key={i} cx={x(i)} cy={y(p.value)} r={hover === i ? 5 : 4} className={`pchart-dot${p.n < 3 ? ' few' : ''}`} />
          ))}
          {lastIdx >= 0 && hover === null && (
            <text x={x(lastIdx)} y={y(points[lastIdx].value!) - 10} textAnchor="middle" className="pchart-label">{points[lastIdx].value}{unit}</text>
          )}
          {/* Zonas de hover más anchas que el punto */}
          {points.map((_, i) => (
            <rect key={`h${i}`} x={x(i) - (W - L - R) / Math.max(points.length - 1, 1) / 2} y={T} width={(W - L - R) / Math.max(points.length - 1, 1)} height={H - T - B}
              fill="transparent" onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)} />
          ))}
        </svg>
        {h && (
          <div className="pchart-tip" style={{ left: `${(x(hover!) / W) * 100}%` }}>
            <strong>{h.label}</strong><br />{h.value ?? t('comun.sinDato')}{unit} · {t('grafico.partidas', { count: h.n })}
          </div>
        )}
      </div>
      {leyenda && <p className="pchart-leyenda">{leyenda}</p>}
    </figure>
  );
}
