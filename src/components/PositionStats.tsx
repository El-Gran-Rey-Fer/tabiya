import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dueOf, isLearned, isNew, type CardRow } from '../lib/srs';
import { relative } from '../lib/format';
import { failedWith } from '../lib/store';
import { numero } from '../i18n';
import { fmtSan } from '../lib/notation';
import { positionStatsView } from '../lib/positionStatsView';

/** Datos de repaso de una jugada tuya (común a todos tus repertorios que la tienen) y con qué fallas. */
export function PositionStats({ card, san, epd, to, games, gamesOn }: { card: CardRow | undefined; san: string; epd: string; to: string; games?: { ok: number; fail: number }; gamesOn?: boolean }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState<{ san: string; count: number }[]>([]);
  useEffect(() => { let on = true; setFailed([]); failedWith(epd, to).then((f) => on && setFailed(f)); return () => { on = false; }; }, [epd, to]);
  const failedLine = failed.length > 0 && (
    <p className="muted pos-failed">{t('posicion.fallasCon', { list: failed.map((f) => (f.count > 1 ? `${fmtSan(f.san)} ×${f.count}` : fmtSan(f.san))).join(' · ') })}</p>
  );
  const v = positionStatsView(card, games);
  // Con el ajuste encendido la fila sale siempre en tus jugadas; sin partidas, lo dice.
  const gamesRow = (gamesOn || (games && v.gamesTotal > 0)) && (
    <div><dt>{t('posicion.aciertosPartidas')}</dt><dd>{v.gamesTotal > 0
      ? t('posicion.aciertosValor', { pct: Math.round((v.gamesOk / v.gamesTotal) * 100), ok: v.gamesOk, total: v.gamesTotal })
      : t('posicion.sinPartidas')}</dd></div>
  );
  if (!card || isNew(card))
    return (<>
      <p className="muted pos-stats">{card?.failures ? t('posicion.sinAcertar', { san: fmtSan(san), count: card.failures }) : t('posicion.sinEstudiar', { san: fmtSan(san) })}</p>
      {gamesRow && <dl className="pos-stats">{gamesRow}</dl>}
      {failedLine}
    </>);
  const total = v.studyTotal;
  const pct = total ? Math.round((v.studyOk / total) * 100) : 0;
  const last = card.fsrs?.last_review ? new Date(card.fsrs.last_review) : undefined;
  const next = dueOf(card);
  return (<>
    <dl className="pos-stats">
      <div className="pos-stats-title"><dt>{t('posicion.tuJugada')}</dt><dd><strong>{fmtSan(san)}</strong></dd></div>
      <div><dt>{t('posicion.aciertos')}</dt><dd>{total ? t('posicion.aciertosValor', { pct, ok: v.studyOk, total }) : t('posicion.vista')}</dd></div>
      {gamesRow}
      <div><dt>{t('posicion.ultimaVez')}</dt><dd>{last ? relative(last) : t('comun.sinDato')}</dd></div>
      <div><dt>{t('posicion.seguidos')}</dt><dd>{numero(card.streak)}</dd></div>
      <div><dt>{t('posicion.proximo')}</dt><dd>{relative(next)}</dd></div>
      <div><dt>{t('posicion.estado')}</dt><dd>{isLearned(card) ? t('posicion.aprendida') : t('posicion.aprendiendo')}</dd></div>
    </dl>
    {failedLine}
  </>);
}
