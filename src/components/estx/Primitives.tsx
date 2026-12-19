import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/** Selector con segmentos de la maqueta (Blancas/Negras, Mes/Trimestre...). */
export function Seg<T extends string>({ label, options, value, onChange, className }: {
  label: string; options: { value: T; label: ReactNode; aria?: string }[]; value: T; onChange: (v: T) => void; className?: string;
}) {
  return (
    <div className={`seg${className ? ` ${className}` : ''}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-label={o.aria} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

/** Punto de color del repertorio: blancas o negras. */
export const Sw = ({ color }: { color: 'white' | 'black' }) => <span className={`sw ${color === 'white' ? 'w' : 'b'}`} aria-hidden="true" />;

const iconChart = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="3" /><path d="M7 15l3-4 3 3 4-6" />
  </svg>
);

/** Estado vacío: aún no hay nada que contar. */
export function Vacio({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <div className="card empty">
      {iconChart}
      <b>{title}</b>
      {action && onAction && <button type="button" className="btn" onClick={onAction}>{action}</button>}
    </div>
  );
}

/** Un bloque que no ha podido cargar: nunca un cero inventado. */
export function SinDatos({ onRetry }: { onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="card empty" role="status" style={{ padding: '20px 16px' }}>
      {iconChart}
      <span className="muted">{t('est.sinDatos')}</span>
      {onRetry && <button type="button" className="btn alt" onClick={onRetry}>{t('est.reintentar')}</button>}
    </div>
  );
}

/** Texto discreto dentro de una tarjeta vacía (por ejemplo "Nada que estudiar"). */
export const Nada = ({ text }: { text: string }) => (
  <div className="card empty" style={{ padding: '20px 16px' }}>{iconChart}<span className="muted">{text}</span></div>
);

/** Hueco con el alto del bloque mientras carga, para que lo de debajo no se mueva. */
export const Hueco = ({ h }: { h: number }) => <div className="sk" style={{ height: h }} aria-hidden="true" />;

/** Poco que enseñar aún: barra hacia el mínimo para que aparezca el bloque. */
export function Pocos({ text, done, of, count }: { text: string; done: number; of: number; count: string }) {
  const pct = Math.max(0, Math.min(100, Math.round((100 * done) / of)));
  return (
    <div className="card ph">
      <div className="muted">{text}</div>
      <div className="t" role="img" aria-label={`${done} / ${of}`}><span style={{ width: `${pct}%` }} /></div>
      <b className="num" style={{ fontSize: '1.2rem' }}>{count}</b>
    </div>
  );
}
