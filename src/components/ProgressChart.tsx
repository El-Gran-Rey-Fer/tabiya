import { useState } from 'react';
import { useTranslation } from 'react-i18next';

export interface Pt { label: string; value: number | undefined; n: number }

/**
 * Rango del eje vertical: ajustado a los datos (con un margen) para que se note el cambio, sin pasar de 0 a 100.
 * Si no hay datos, o todos son iguales, da un rango pequeño alrededor del valor.
 */
export function rangoEje(vals: number[]): { min: number; max: number } {
  if (vals.length === 0) return { min: 0, max: 100 };
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * 0.15, 2);
  return { min: Math.max(0, lo - pad), max: Math.min(100, hi + pad) };
}

/**
 * Gráfica de línea, una sola serie: título, último valor en grande, eje Y con 3 marcas en %, cuadrícula suave,
 * etiqueta de periodo en el eje X (cada punto, o cada dos si hay muchos) y el valor de cada punto encima.
 * En móvil van apiladas a ancho completo; en pantallas anchas, en fila de tres. `tone` es el color de la fila
 * del mismo nombre en "Cómo salen tus partidas del libro".
 */
export function ProgressChart({ title, points, tone, unit = ' %' }: {
  title: string; points: Pt[]; tone: 'end' | 'gap' | 'mine'; unit?: string;
}) {
  const { t } = useTranslation();
  const [hover, setHover] = useState<number | null>(null);
  const W = 260, H = 170, L = 34, R = 12, T = 14, B = 24;
  const n = points.length;
  const { min, max } = rangoEje(points.map((p) => p.value).filter((v): v is number => v !== undefined));
  const span = Math.max(max - min, 1);
  const x = (i: number) => L + (n === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
  const y = (v: number) => T + (1 - (v - min) / span) * (H - T - B);
  const ticks = [min, min + span / 2, max];
  const path = points.map((p, i) => (p.value === undefined ? null : `${x(i)},${y(p.value)}`)).filter(Boolean).join(' ');
  const lastIdx = points.map((p) => p.value !== undefined).lastIndexOf(true);
  const shown = hover !== null ? points[hover] : lastIdx >= 0 ? points[lastIdx] : undefined;
  const step = (W - L - R) / Math.max(n - 1, 1);
  // Con pocos periodos, cada punto lleva su etiqueta y su valor; con muchos, cada dos, y el valor solo al tocar.
  const every = n <= 6 ? 1 : 2;
  const showAllValues = n <= 6;

  return (
    <figure className={`pmini ${tone}`}>
      <figcaption>{title}</figcaption>
      <strong className="pmini-val">{shown?.value === undefined ? t('comun.sinDato') : `${shown.value}${unit}`}</strong>
      <span className="muted small pmini-when">{hover !== null && shown ? shown.label : ' '}</span>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" className="pmini-svg"
        aria-label={`${title}: ${points.map((p) => `${p.label} ${p.value ?? t('comun.sinDato')}${unit}`).join(', ')}`}
        onMouseLeave={() => setHover(null)}>
        {ticks.map((v, k) => (
          <g key={k}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="pchart-grid" />
            <text x={L - 6} y={y(v)} dy="0.32em" textAnchor="end" className="pchart-axis">{`${Math.round(v)}%`}</text>
          </g>
        ))}
        {points.map((p, i) => (i % every === 0 || i === n - 1) && (
          <text key={`x${i}`} x={x(i)} y={H - 6} textAnchor="middle" className="pchart-axis">{p.label}</text>
        ))}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} className="pchart-cross" />}
        <polyline points={path} className="pmini-line" />
        {points.map((p, i) => p.value !== undefined && (
          <circle key={`c${i}`} cx={x(i)} cy={y(p.value)} r={hover === i ? 4.5 : 3.5} className="pmini-dot" />
        ))}
        {points.map((p, i) => p.value !== undefined && (showAllValues || hover === i || i === lastIdx) && (
          <text key={`v${i}`} x={x(i)} y={y(p.value) - 8} textAnchor="middle" className="pchart-label">{`${p.value}`}</text>
        ))}
        {points.map((_, i) => (
          <rect key={`h${i}`} x={x(i) - step / 2} y={T} width={step} height={H - T - B} fill="transparent"
            onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)} />
        ))}
      </svg>
    </figure>
  );
}
