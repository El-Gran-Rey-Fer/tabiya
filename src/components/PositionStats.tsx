import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dueOf, isLearned, isNew, type CardRow } from '../lib/srs';
import { relative } from '../lib/format';
import { failedWith } from '../lib/store';
import { numero } from '../i18n';
import { fmtSan } from '../lib/notation';

/** "pendiente" si el próximo repaso ya pasó; si no, la fecha relativa. */
export function nextReviewText(next: Date, now: Date, pendiente: string): string {
  return next.getTime() <= now.getTime() ? pendiente : relative(next);
}

/** Datos de repaso de una jugada tuya (común a todos tus repertorios que la tienen) y con qué fallas. */
export function PositionStats({ card, san, epd, to }: { card: CardRow | undefined; san: string; epd: string; to: string }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState<{ san: string; count: number }[]>([]);
  useEffect(() => { let on = true; setFailed([]); failedWith(epd, to).then((f) => on && setFailed(f)); return () => { on = false; }; }, [epd, to]);
  const failedLine = failed.length > 0 && (
    <p className="muted pos-failed">{t('posicion.fallasCon', { list: failed.map((f) => (f.count > 1 ? `${fmtSan(f.san)} ×${f.count}` : fmtSan(f.san))).join(' · ') })}</p>
  );
  if (!card || isNew(card))
    return (<>
      <p className="muted pos-stats">{card?.failures ? t('posicion.sinAcertar', { san: fmtSan(san), count: card.failures }) : t('posicion.sinEstudiar', { san: fmtSan(san) })}</p>
      {failedLine}
    </>);
  const total = card.successes + card.failures;
  const pct = total ? Math.round((card.successes / total) * 100) : 0;
  const last = card.fsrs?.last_review ? new Date(card.fsrs.last_review) : undefined;
  const next = dueOf(card);
  return (<>
    <dl className="pos-stats">
      <div className="pos-stats-title"><dt>{t('posicion.tuJugada')}</dt><dd><strong>{fmtSan(san)}</strong></dd></div>
      <div><dt>{t('posicion.aciertos')}</dt><dd>{total ? t('posicion.aciertosValor', { pct, ok: card.successes, total }) : t('posicion.vista')}</dd></div>
      <div><dt>{t('posicion.ultimaVez')}</dt><dd>{last ? relative(last) : t('comun.sinDato')}</dd></div>
      <div><dt>{t('posicion.seguidos')}</dt><dd>{numero(card.streak)}</dd></div>
      <div><dt>{t('posicion.proximo')}</dt><dd>{nextReviewText(next, new Date(), t('posicion.pendiente'))}</dd></div>
      <div><dt>{t('posicion.estado')}</dt><dd>{isLearned(card) ? t('posicion.aprendida') : t('posicion.aprendiendo')}</dd></div>
    </dl>
    {failedLine}
  </>);
}
