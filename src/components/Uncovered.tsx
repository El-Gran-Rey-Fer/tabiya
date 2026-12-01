import { useTranslation } from 'react-i18next';
import { numero } from '../i18n';
import { fmtSan } from '../lib/notation';
import { MiniBoard } from './MiniBoard';
import { Skeleton } from './Skeleton';
import { epdToFen } from '../lib/store';
import type { UncoveredRow } from '../lib/gamesStore';

/**
 * Lo que más te puede salir y tu libro no tiene, según Lichess: jugadas del rival pesadas por lo a
 * menudo que llegas a la posición. El cálculo es del servidor (uncovered_summary); esto solo lo enseña.
 * `textOf` da el texto de la línea y la jugada ("1.e4 e5 2.Nf3") si el árbol del repertorio está cargado;
 * sin él, la fila enseña solo la jugada.
 */
export function UncoveredTable({ rows, textOf, repName, showRep, onOpenAt }: {
  /** null: aún cargando (esqueleto con su título); vacía: sin sección */
  rows: UncoveredRow[] | null;
  textOf: (repertoireId: string, epd: string, san: string) => string | undefined;
  repName: (repertoireId: string) => string;
  /** Con todos los repertorios, de cuál es cada fila */
  showRep: boolean;
  onOpenAt: (repertoireId: string, epd: string) => void;
}) {
  const { t } = useTranslation();
  if (rows && !rows.length) return null;
  return (
    <>
      <h3>{t('stats.noCubres')}</h3>
      <p className="muted">{t('stats.noCubresHint')}</p>
      {!rows ? <Skeleton kind="boardTable" /> : <div className="table-scroll"><table className="stats-table">
        <thead><tr><th></th><th>{t('stats.posicion')}</th><th>{t('stats.frecuencia')}</th><th></th></tr></thead>
        <tbody>
          {rows.map((u) => {
            const rid = u.repertoire_id;
            const text = rid ? textOf(rid, u.epd, u.san) : undefined;
            return (
              <tr key={`${u.color}|${u.epd}|${u.san}`}>
                <td className="board-cell"><MiniBoard fen={epdToFen(u.epd)} orientation={u.color} arrows={[{ san: u.san, brush: 'red' }]} /></td>
                <td>
                  {showRep && rid && <><span className="muted small">{repName(rid)}</span><br /></>}
                  <strong>{text ?? fmtSan(u.san)}</strong>
                </td>
                <td>{numero(u.freq * 100, { maximumFractionDigits: u.freq < 0.1 ? 1 : 0 })} %</td>
                <td>{rid && <button className="link" onClick={() => onOpenAt(rid, u.epd)}>{t('stats.verArbol')}</button>}</td>
              </tr>
            );
          })}
        </tbody>
      </table></div>}
    </>
  );
}
