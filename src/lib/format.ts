import i18n, { t } from '../i18n';

// Se crea por idioma: el formato cambia si cambia el idioma.
const rtfs = new Map<string, Intl.RelativeTimeFormat>();
const rtf = () => {
  const l = i18n.language || 'es';
  if (!rtfs.has(l)) rtfs.set(l, new Intl.RelativeTimeFormat(l, { numeric: 'auto' }));
  return rtfs.get(l)!;
};

/** "hace 7 semanas", "dentro de 3 años", "mañana"… */
export function relative(date: Date, now = new Date()): string {
  const s = (date.getTime() - now.getTime()) / 1000;
  const abs = Math.abs(s);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 365 * 86400], ['month', 30 * 86400], ['week', 7 * 86400], ['day', 86400], ['hour', 3600], ['minute', 60],
  ];
  for (const [u, secs] of units) if (abs >= secs) return rtf().format(Math.round(s / secs), u);
  return s < 0 ? t('tiempo.haceMomento') : t('tiempo.ahora');
}
