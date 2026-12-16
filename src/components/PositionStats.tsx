import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dueOf, isLearned, isNew, type CardRow } from '../lib/srs';
import { relative } from '../lib/format';
import { failedWith } from '../lib/store';
import { numero } from '../i18n';
import { fmtSan } from '../lib/notation';
import { positionStatsView, type MoveTotals } from '../lib/positionStatsView';

/** "pendiente" si el próximo repaso ya pasó; si no, la fecha relativa. */
export function nextReviewText(next: Date, now: Date, pendiente: string): string {
  return next.getTime() <= now.getTime() ? pendiente : relative(next);
}

/** Datos de repaso de una jugada tuya (común a todos tus repertorios que la tienen) y con qué fallas. */
export function PositionStats({ card, san, epd, to, games, gamesOn, gamesUnknown }: { card: CardRow | undefined; san: string; epd: string; to: string; games?: MoveTotals; gamesOn?: boolean; gamesUnknown?: boolean }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState<{ san: string; count: number }[]>([]);
  useEffect(() => { let on = true; setFailed([]); failedWith(epd, to).then((f) => on && setFailed(f)); return () => { on = false; }; }, [epd, to]);
  const failedLine = failed.length > 0 && (
    <p className="muted pos-failed">{t('posicion.fallasCon', { list: failed.map((f) => (f.count > 1 ? `${fmtSan(f.san)} ×${f.count}` : fmtSan(f.san))).join(' · ') })}</p>
  );
  const v = positionStatsView(card, games);
  const pctOf = (ok: number, total: number) => (total ? Math.round((ok / total) * 100) : 0);
  const value = (ok: number, total: number) => t('posicion.aciertosValor', { pct: pctOf(ok, total), ok, total });
  // Con el ajuste encendido, el total se reparte en dos celdas paralelas a "Aciertos" (siempre las dos).
  const splitRows = gamesOn && (<>
    <div><dt>{t('posicion.aciertosPartidas')}</dt><dd>{gamesUnknown ? t('comun.sinDato') : value(v.gamesOk, v.gamesTotal)}</dd></div>
    <div><dt>{t('posicion.aciertosEstudio')}</dt><dd>{gamesUnknown ? t('comun.sinDato') : value(v.studyOk, v.studyTotal)}</dd></div>
  </>);
  if (!card || isNew(card))
    return (<>
      <p className="muted pos-stats">{card?.failures ? t('posicion.sinAcertar', { san: fmtSan(san), count: card.failures }) : t('posicion.sinEstudiar', { san: fmtSan(san) })}</p>
      {splitRows && <dl className="pos-stats">{splitRows}</dl>}
      {failedLine}
    </>);
  const shown = gamesOn && !gamesUnknown ? { ok: v.totalOk, total: v.total } : { ok: v.studyOk, total: v.studyTotal };
  const total = shown.total;
  const pct = pctOf(shown.ok, total);
  const last = card.fsrs?.last_review ? new Date(card.fsrs.last_review) : undefined;
  const next = dueOf(card);
  return (<>
    <dl className="pos-stats">
      <div className="pos-stats-title"><dt>{t('posicion.tuJugada')}</dt><dd><strong>{fmtSan(san)}</strong></dd></div>
      <div><dt>{t('posicion.aciertos')}</dt><dd>{total ? t('posicion.aciertosValor', { pct, ok: shown.ok, total }) : t('posicion.vista')}</dd></div>
      {splitRows}
      <div><dt>{t('posicion.ultimaVez')}</dt><dd>{last ? relative(last) : t('comun.sinDato')}</dd></div>
      <div><dt>{t('posicion.seguidos')}</dt><dd>{numero(card.streak)}</dd></div>
      <div><dt>{t('posicion.proximo')}</dt><dd>{nextReviewText(next, new Date(), t('posicion.pendiente'))}</dd></div>
      <div><dt>{t('posicion.estado')}</dt><dd>{isLearned(card) ? t('posicion.aprendida') : t('posicion.aprendiendo')}</dd></div>
    </dl>
    {failedLine}
  </>);
}
