import { useState } from 'react';
import { useTranslation } from 'react-i18next';

export interface Pt { label: string; value: number | undefined; n: number }

/**
 * Minigráfica de línea, una sola serie: un valor por periodo y el último a la derecha. Se apilan de a tres
 * en Estadísticas; el color (`tone`) es el de la fila del mismo nombre en "Cómo salen tus partidas del libro".
 * Con el dedo o el ratón sobre un punto, a la derecha se ve el valor de ese periodo.
 */
export function ProgressChart({ title, points, tone, unit = ' %', max = 100 }: {
  title: string; points: Pt[]; tone: 'end' | 'gap' | 'mine'; unit?: string; max?: number;
}) {
  const { t } = useTranslation();
  const [hover, setHover] = useState<number | null>(null);
  const W = 240, H = 44, L = 6, R = 6, T = 6, B = 6;
  const x = (i: number) => L + (points.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (points.length - 1));
  const y = (v: number) => T + (1 - Math.min(v, max) / max) * (H - T - B);
  const path = points.map((p, i) => (p.value === undefined ? null : `${x(i)},${y(p.value)}`)).filter(Boolean).join(' ');
  const lastIdx = points.map((p) => p.value !== undefined).lastIndexOf(true);
  const shown = hover !== null ? points[hover] : lastIdx >= 0 ? points[lastIdx] : undefined;
  const step = (W - L - R) / Math.max(points.length - 1, 1);

  return (
    <figure className={`pmini ${tone}`}>
      <figcaption>{title}</figcaption>
      <div className="pmini-row">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" preserveAspectRatio="none"
          aria-label={`${title}: ${points.map((p) => `${p.label} ${p.value ?? t('comun.sinDato')}${unit}`).join(', ')}`}
          onMouseLeave={() => setHover(null)}>
          <line x1={L} x2={W - R} y1={H - B} y2={H - B} className="pchart-grid" />
          <polyline points={path} className="pmini-line" vectorEffect="non-scaling-stroke" />
          {points.map((p, i) => p.value !== undefined && (
            <circle key={i} cx={x(i)} cy={y(p.value)} r={hover === i || i === lastIdx ? 3.5 : 2.5} className={`pmini-dot${p.n < 3 ? ' few' : ''}`} />
          ))}
          {points.map((_, i) => (
            <rect key={`h${i}`} x={x(i) - step / 2} y={0} width={step} height={H} fill="transparent"
              onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)} />
          ))}
        </svg>
        <div className="pmini-val">
          <strong>{shown?.value === undefined ? t('comun.sinDato') : `${shown.value}${unit}`}</strong>
          {hover !== null && shown && <span className="muted small">{shown.label}</span>}
        </div>
      </div>
    </figure>
  );
}
