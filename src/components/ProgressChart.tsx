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
 * Minigráfica de línea, una sola serie: una columna por tarjeta, con el título, el último valor en grande
 * y la línea debajo. Se ponen en fila de tres (en móvil, con scroll horizontal). El color (`tone`) es el de la
 * fila del mismo nombre en "Cómo salen tus partidas del libro".
 * Con el dedo o el ratón sobre un punto, arriba se ve el valor de ese periodo.
 */
export function ProgressChart({ title, points, tone, unit = ' %' }: {
  title: string; points: Pt[]; tone: 'end' | 'gap' | 'mine'; unit?: string;
}) {
  const { t } = useTranslation();
  const [hover, setHover] = useState<number | null>(null);
  const W = 120, H = 70, P = 6;
  const { min, max } = rangoEje(points.map((p) => p.value).filter((v): v is number => v !== undefined));
  const span = Math.max(max - min, 1);
  const x = (i: number) => P + (points.length === 1 ? (W - 2 * P) / 2 : (i * (W - 2 * P)) / (points.length - 1));
  const y = (v: number) => P + (1 - (v - min) / span) * (H - 2 * P);
  const path = points.map((p, i) => (p.value === undefined ? null : `${x(i)},${y(p.value)}`)).filter(Boolean).join(' ');
  const lastIdx = points.map((p) => p.value !== undefined).lastIndexOf(true);
  const shown = hover !== null ? points[hover] : lastIdx >= 0 ? points[lastIdx] : undefined;
  const step = (W - 2 * P) / Math.max(points.length - 1, 1);
  const first = points[0]?.label ?? '';
  const last = points[points.length - 1]?.label ?? '';

  return (
    <figure className={`pmini ${tone}`}>
      <figcaption>{title}</figcaption>
      <strong className="pmini-val">{shown?.value === undefined ? t('comun.sinDato') : `${shown.value}${unit}`}</strong>
      <span className="muted small pmini-when">{hover !== null && shown ? shown.label : ' '}</span>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" preserveAspectRatio="none"
        aria-label={`${title}: ${points.map((p) => `${p.label} ${p.value ?? t('comun.sinDato')}${unit}`).join(', ')}`}
        onMouseLeave={() => setHover(null)}>
        <line x1={P} x2={W - P} y1={H - P} y2={H - P} className="pchart-grid" />
        <polyline points={path} className="pmini-line" vectorEffect="non-scaling-stroke" />
        {points.map((p, i) => p.value !== undefined && (
          <circle key={i} cx={x(i)} cy={y(p.value)} r={hover === i ? 3.5 : 2.5} className="pmini-dot" />
        ))}
        {points.map((_, i) => (
          <rect key={`h${i}`} x={x(i) - step / 2} y={0} width={step} height={H} fill="transparent"
            onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)} />
        ))}
      </svg>
      <div className="pmini-x muted small"><span>{first}</span><span>{last}</span></div>
    </figure>
  );
}
