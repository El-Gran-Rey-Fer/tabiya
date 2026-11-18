const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });

/** "hace 7 semanas", "dentro de 3 años", "mañana"… */
export function relative(date: Date, now = new Date()): string {
  const s = (date.getTime() - now.getTime()) / 1000;
  const abs = Math.abs(s);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 365 * 86400], ['month', 30 * 86400], ['week', 7 * 86400], ['day', 86400], ['hour', 3600], ['minute', 60],
  ];
  for (const [u, secs] of units) if (abs >= secs) return rtf.format(Math.round(s / secs), u);
  return s < 0 ? 'hace un momento' : 'ahora';
}
