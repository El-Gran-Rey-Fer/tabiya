import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StaticBoard } from '../MiniBoard';
import { byElo, eloDiff, fraseSalidas, signed, type EloSums, type ExitCounts, type SummaryBranch, type SummaryRep, type SummaryTotal } from '../../lib/estadisticasApi';
import { percentsSumming100 } from '../../lib/stats';
import { epdToFen } from '../../lib/store';

/** Cuántas fichas se ven antes de "Ver los N". */
const VISIBLES = 3;
/** La frase de la tarjeta según el trozo más grande de la barra. */
const FRASE = { gap: 'fraseRival', mine: 'fraseTu', end: 'fraseFinal' } as const;
const pcts = (c: ExitCounts) => percentsSumming100([c.end, c.gap, c.mine]);

/** La barra de las tres salidas. */
function Tres({ counts }: { counts: ExitCounts }) {
  const { t } = useTranslation();
  const [end, gap, mine] = pcts(counts);
  return (
    <span className="tres" role="img" aria-label={t('est.salidas.aria', { end, gap, mine })}>
      <span className="e" style={{ flex: counts.end }} /><span className="g" style={{ flex: counts.gap }} /><span className="m" style={{ flex: counts.mine }} />
    </span>
  );
}

function Leyenda() {
  const { t } = useTranslation();
  return (
    <div className="ley">
      <span><i className="e" />{t('est.salidas.end')}</span><span><i className="g" />{t('est.salidas.gap')}</span><span><i className="m" />{t('est.salidas.mine')}</span>
    </div>
  );
}

function Elo({ sums }: { sums: EloSums }) {
  const { t } = useTranslation();
  const diff = eloDiff(sums);
  if (!diff) return <span className="elo pocas">{t('est.reps.pocas')}</span>;
  return <span className={`elo ${diff.tone}`}>{t('est.reps.elo', { n: signed(diff.value) })}</span>;
}

/** Tarjeta de cabecera: cuántas partidas, cómo acaba el libro en ellas y la frase. */
export function Cabecera({ total, recent }: { total: SummaryTotal; recent: boolean }) {
  const { t } = useTranslation();
  const frase = fraseSalidas(total);
  const values = pcts(total);
  return (
    <div className="panel">
      <span className="small">{t(recent ? 'est.salidas.recientes' : 'est.nPartidas', { count: total.games })}</span>
      {total.games > 0 && (
        <>
          <p className="frase">{t(`est.salidas.${FRASE[frase.kind]}`, { of10: frase.of10 })}</p>
          <Tres counts={total} />
          <div className="tri">
            {(['end', 'gap', 'mine'] as const).map((k, i) => (
              <div key={k}><b>{values[i]}%</b><span><i className={k[0]} />{t(`est.salidas.${k}`)}</span></div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export const Tablero = ({ epd, color }: { epd: string; color: 'white' | 'black' }) => <span className="tab">{epd && <StaticBoard fen={epdToFen(epd)} orientation={color} />}</span>;
export const Lado = ({ color }: { color: 'white' | 'black' }) => {
  const { t } = useTranslation();
  return <span className={`badge ${color}`}>{t(`color.${color}`)}</span>;
};

/** "Tus repertorios": peor diferencia en Elo primero; al tocar uno se abren sus estadísticas. */
export function Repertorios({ reps, total, onOpen }: { reps: SummaryRep[]; total: number; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const sorted = byElo(reps);
  return (
    <section aria-labelledby="h-srep">
      <h2 id="h-srep">{t('est.reps.titulo')}</h2>
      <div className="fichas">
        {(all ? sorted : sorted.slice(0, VISIBLES)).map((r) => (
          <button key={r.id} type="button" className="card ficha" onClick={() => onOpen(r.id)}>
            <Tablero epd={r.key_epd} color={r.color} />
            <span className="datos">
              <span className="nombre">{r.name}</span>
              <Lado color={r.color} />
              <span className="muted small">{t('est.reps.partidas', { count: r.games, pct: total ? Math.round((100 * r.games) / total) : 0 })}</span>
              <Elo sums={r} />
            </span>
            <Tres counts={r} />
          </button>
        ))}
      </div>
      <Leyenda />
      {sorted.length > VISIBLES && (
        <button type="button" className="enlace" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? t('est.verMenos') : t('est.reps.ver', { count: sorted.length })}
        </button>
      )}
    </section>
  );
}

/** Dentro de un repertorio: su tablero, color y diferencia en Elo. */
export function RepTitulo({ rep }: { rep: SummaryRep }) {
  return (
    <div className="rep-titulo">
      <Tablero epd={rep.key_epd} color={rep.color} />
      <div className="datos">
        <h2>{rep.name}</h2>
        <Lado color={rep.color} />
        <Elo sums={rep} />
      </div>
    </div>
  );
}

/** "Por rama": solo si hay partidas en alguna rama con nombre; lo demás va a "Resto", al final. */
export function Ramas({ branches }: { branches: SummaryBranch[] }) {
  const { t } = useTranslation();
  if (!branches.some((b) => b.epd)) return null;
  const rows = [...byElo(branches.filter((b) => b.epd)), ...branches.filter((b) => !b.epd)];
  return (
    <section aria-labelledby="h-ape">
      <h2 id="h-ape">{t('est.porRama')}</h2>
      <div className="card ramas">
        {rows.map((b) => (
          <div key={b.epd ?? ''} className="rama">
            <div className="linea"><span className="nombre">{b.name ?? t('est.reps.resto')}</span><Elo sums={b} /></div>
            <Tres counts={b} />
            <span className="muted small">{t('est.nPartidas', { count: b.games })}</span>
          </div>
        ))}
      </div>
      <Leyenda />
    </section>
  );
}
