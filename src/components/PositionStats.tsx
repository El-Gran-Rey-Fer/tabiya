import { isLearned, isNew, type CardRow } from '../lib/srs';
import { relative } from '../lib/format';

/** Datos de repaso de una jugada tuya (de la posición desde la que la juegas). */
export function PositionStats({ card, san }: { card: CardRow | undefined; san: string }) {
  if (!card || isNew(card)) return <p className="muted pos-stats">Tu jugada {san}: sin estudiar todavía.</p>;
  const total = card.successes + card.failures;
  const pct = total ? Math.round((card.successes / total) * 100) : 0;
  const last = card.fsrs?.last_review ? new Date(card.fsrs.last_review) : undefined;
  const next = new Date(card.fsrs ? card.fsrs.due : card.due!);
  return (
    <dl className="pos-stats">
      <div className="pos-stats-title"><dt>Tu jugada</dt><dd><strong>{san}</strong></dd></div>
      <div><dt>Aciertos</dt><dd>{total ? `${pct} % (${card.successes}/${total})` : 'vista, sin probar'}</dd></div>
      <div><dt>Última vez</dt><dd>{last ? relative(last) : '—'}</dd></div>
      <div><dt>Aciertos seguidos</dt><dd>{card.streak}</dd></div>
      <div><dt>Próximo repaso</dt><dd>{relative(next)}</dd></div>
      <div><dt>Estado</dt><dd>{isLearned(card) ? 'Aprendida' : 'Aprendiendo'}</dd></div>
    </dl>
  );
}
