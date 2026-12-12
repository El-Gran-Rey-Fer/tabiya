import { useTranslation } from 'react-i18next';
import { numero } from '../i18n';
import { tonoPuntuacion } from '../lib/salidasImportantes';
import { pctOf } from '../lib/stats';

/** Barra horizontal de puntuación (0 a 100 %), rojo bajo el 45 %, neutra de 45 a 55 y verde por encima. */
export function ScoreBar({ pct }: { pct: number | undefined }) {
  const { t } = useTranslation();
  if (pct === undefined) return <div className="sbar" aria-hidden="true" />;
  return (
    <div className="sbar" role="img" aria-label={t('stats.puntuacionPct', { pct })}>
      <div className={`sbar-fill ${tonoPuntuacion(pct)}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </div>
  );
}

/** Barra apilada: cada tramo con su clase de color y su ancho proporcional a su valor. */
export function StackBar({ parts, label }: { parts: { cls: string; value: number }[]; label: string }) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  return (
    <div className="stackbar" role="img" aria-label={label}>
      {total > 0 && parts.filter((p) => p.value > 0).map((p) => <div key={p.cls} className={p.cls} style={{ flexGrow: p.value }} />)}
    </div>
  );
}

/** Barra de fallos sobre intentos de una posición difícil. */
export function FailBar({ failures, attempts }: { failures: number; attempts: number }) {
  const { t } = useTranslation();
  const pct = pctOf(failures, attempts) ?? 0;
  return (
    <div className="sbar" role="img" aria-label={t('stats.fallosDeIntentos', { fallos: numero(failures), intentos: numero(attempts) })}>
      <div className="sbar-fill bad" style={{ width: `${pct}%` }} />
    </div>
  );
}
