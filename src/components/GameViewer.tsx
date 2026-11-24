import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Board } from './Board';
import { Modal } from './Modal';
import { Icon } from './Icon';
import { gameLine } from '../lib/games';
import { loadGamePgn, type StoredGame } from '../lib/gamesStore';
import { fmtSan } from '../lib/notation';
import { parseFen } from 'chessops/fen';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { makeSquare } from 'chessops/util';
import { deviationText } from './Games';

/** Flecha de una jugada (SAN) en una posición (FEN). */
function arrowOf(fen: string, san: string, brush: 'green' | 'red') {
  const pos = Chess.fromSetup(parseFen(fen).unwrap());
  if (pos.isErr) return undefined;
  const m = parseSan(pos.value, san);
  return m && 'from' in m ? { orig: makeSquare(m.from), dest: makeSquare(m.to), brush } : undefined;
}

/**
 * Una partida en el tablero, abierta en el momento en que se salió del libro
 * (con lo que se jugó en rojo y lo de tu libro en verde). Se puede avanzar y
 * retroceder por toda la partida, ir al repertorio o entrenar esa posición.
 */
export function GameViewer({ game, repName, onClose, onOpenAt, onTrainAt }: {
  game: StoredGame; repName?: string; onClose: () => void;
  onOpenAt: (repertoireId: string, epd: string) => void; onTrainAt?: (repertoireId: string, epd: string) => void;
}) {
  const { t } = useTranslation();
  const [pgn, setPgn] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { loadGamePgn(game.id).then(setPgn).catch((e) => setError(e instanceof Error ? e.message : String(e))); }, [game.id]);
  const line = useMemo(() => (pgn ? gameLine(pgn) : undefined), [pgn]);
  const d = game.deviation;
  const devAt = d ? Math.max(0, d.ply - 1) : 0; // posición antes de la jugada que se salió
  const [at, setAt] = useState<number | null>(null);
  const ply = at ?? devAt;
  const last = line ? line.fens.length - 1 : 0;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') setAt((p) => Math.max(0, (p ?? devAt) - 1));
      if (e.key === 'ArrowRight') setAt((p) => Math.min(last, (p ?? devAt) + 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [devAt, last]);

  const fen = line?.fens[Math.min(ply, last)];
  const arrows = fen && d && ply === devAt
    ? [...d.expected.map((s) => arrowOf(fen, s, 'green')), d.played ? arrowOf(fen, d.played, 'red') : undefined].filter((a) => !!a)
    : [];
  const lastMove = line && ply > 0 ? line.squares[ply - 1] : undefined;
  const title = [game.opponent ?? '?', game.played_at].filter(Boolean).join(' · ');

  return (
    <Modal title={title} onClose={onClose} footer={<>
      {d && <button onClick={() => onOpenAt(d.repertoire_id, d.epd)}>{t('partidas.verEnRepertorio')}</button>}
      {d && onTrainAt && (d.kind === 'mine' || d.kind === 'gap') && <button className="primary" onClick={() => onTrainAt(d.repertoire_id, d.epd)}>{t('visor.entrenar')}</button>}
    </>}>
      {error && <p className="error">{error}</p>}
      {d && <p className="muted small">{repName ? `${repName}: ` : ''}{deviationText(d)}</p>}
      {!line && !error && <p className="muted">{t('comun.cargando')}</p>}
      {line && fen && (
        <div className="game-viewer">
          <Board fen={fen} orientation={game.user_color ?? 'white'} interactive={false} lastMove={lastMove} arrows={arrows} />
          <div className="game-viewer-nav">
            <button className="icon" aria-label={t('panel.inicio')} onClick={() => setAt(0)}><Icon name="first" /></button>
            <button className="icon" aria-label={t('panel.atras')} disabled={ply === 0} onClick={() => setAt(ply - 1)}><Icon name="prev" /></button>
            {d && <button onClick={() => setAt(devAt)} className={ply === devAt ? 'primary' : ''}>{t('visor.desviacion')}</button>}
            <button className="icon" aria-label={t('visor.adelante')} disabled={ply >= last} onClick={() => setAt(ply + 1)}><Icon name="next" /></button>
          </div>
          <p className="game-viewer-moves">
            {line.sans.map((san, i) => (
              <button key={i} className={`tree-move ${i + 1 === ply ? 'current' : ''} ${d && i + 1 === d.ply ? 'deviation' : ''}`} onClick={() => setAt(i + 1)}>
                {i % 2 === 0 ? `${i / 2 + 1}.` : ''}{fmtSan(san)}
              </button>
            ))}
          </p>
        </div>
      )}
    </Modal>
  );
}
