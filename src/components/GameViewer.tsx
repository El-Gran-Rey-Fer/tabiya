import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Board } from './Board';
import { Modal } from './Modal';
import { Icon } from './Icon';
import { gameLine, gamePositions, moveSquares, viewerPly } from '../lib/games';
import type { Color } from '../lib/repertoire';
import { loadOpenings, openingName } from '../lib/openings';
import { loadGamePgn, type StoredGame } from '../lib/gamesStore';
import { fmtSan } from '../lib/notation';
import { parseFen } from 'chessops/fen';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { deviationText } from './Games';

/** Flecha de una jugada (SAN) en una posición (FEN). */
function arrowOf(fen: string, san: string, brush: 'green' | 'red') {
  const pos = Chess.fromSetup(parseFen(fen).unwrap());
  if (pos.isErr) return undefined;
  const m = parseSan(pos.value, san);
  if (!m || !('from' in m)) return undefined;
  const [orig, dest] = moveSquares(pos.value, m);
  return { orig, dest, brush };
}

/**
 * Una partida en el tablero, abierta en el momento en que se salió del libro
 * (con lo que se jugó en rojo y lo de tu libro en verde). Se puede avanzar y
 * retroceder por toda la partida, ir al repertorio o entrenar esa posición.
 */
export function GameViewer({ game, onClose, onOpenAt, onTrainAt }: {
  game: StoredGame; onClose: () => void;
  /** La posición puede estar en varios repertorios: quien abre decide a cuál (o pregunta). `hint` es solo una pista. */
  onOpenAt: (epd: string, color: Color, hint: string) => void; onTrainAt?: (epd: string, color: Color, hint: string) => void;
}) {
  const { t } = useTranslation();
  const [pgn, setPgn] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { loadGamePgn(game.id).then(setPgn).catch((e) => setError(e instanceof Error ? e.message : String(e))); }, [game.id]);
  const line = useMemo(() => (pgn ? gameLine(pgn) : undefined), [pgn]);
  const d = game.deviation;
  const devAt = d ? viewerPly(d) : 0; // posición antes de la jugada que se salió (la final si no se salió)
  const left = d?.kind !== 'inside'; // en una partida que no se salió no hay desviación que marcar
  const color = game.user_color;
  // Nombre de la apertura, con las posiciones de la propia partida hasta donde se salió del libro.
  const [namesReady, setNamesReady] = useState(false);
  useEffect(() => { loadOpenings().catch(() => {}).finally(() => setNamesReady(true)); }, []);
  const opening = useMemo(() => {
    if (!pgn || !d || !namesReady) return undefined;
    return openingName(gamePositions(pgn).epds.slice(0, devAt + 1));
  }, [pgn, d, devAt, namesReady]);
  const [at, setAt] = useState<number | null>(null);
  const ply = at ?? devAt;
  const last = line ? line.fens.length - 1 : 0;
  useEffect(() => {
    if (!line) return; // hasta que llegue la partida, las flechas no hacen nada
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      setAt((p) => Math.max(0, Math.min(last, (p ?? devAt) + (e.key === 'ArrowLeft' ? -1 : 1))));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [line, devAt, last]);

  const fen = line?.fens[Math.min(ply, last)];
  const arrows = fen && d && ply === devAt
    ? [...d.expected.map((s) => arrowOf(fen, s, 'green')), d.played ? arrowOf(fen, d.played, 'red') : undefined].filter((a) => !!a)
    : [];
  const lastMove = line && ply > 0 ? line.squares[ply - 1] : undefined;
  const title = [game.opponent ?? '?', game.played_at].filter(Boolean).join(' · ');

  return (
    <Modal title={title} onClose={onClose} footer={<>
      {d && color && <button onClick={() => onOpenAt(d.epd, color, d.repertoire_id)}>{t('partidas.verEnRepertorio')}</button>}
      {d && color && onTrainAt && (d.kind === 'mine' || d.kind === 'gap') && <button className="primary" onClick={() => onTrainAt(d.epd, color, d.repertoire_id)}>{t('visor.entrenar')}</button>}
    </>}>
      {error && <p className="error">{error}</p>}
      {d && <p className="muted small">{opening ? `${opening}: ` : ''}{deviationText(d)}</p>}
      {!line && !error && <p className="muted">{t('comun.cargando')}</p>}
      {line && fen && (
        <div className="game-viewer">
          <Board fen={fen} orientation={game.user_color ?? 'white'} interactive={false} lastMove={lastMove} arrows={arrows} />
          <div className="game-viewer-nav">
            <button className="icon" aria-label={t('panel.inicio')} onClick={() => setAt(0)}><Icon name="first" /></button>
            <button className="icon" aria-label={t('panel.atras')} disabled={ply === 0} onClick={() => setAt(ply - 1)}><Icon name="prev" /></button>
            {d && left && <button onClick={() => setAt(devAt)} className={ply === devAt ? 'primary' : ''}>{t('visor.desviacion')}</button>}
            <button className="icon" aria-label={t('visor.adelante')} disabled={ply >= last} onClick={() => setAt(ply + 1)}><Icon name="next" /></button>
          </div>
          <p className="game-viewer-moves">
            {line.sans.map((san, i) => (
              <button key={i} className={`tree-move ${i + 1 === ply ? 'current' : ''} ${d && left && i + 1 === d.ply ? 'deviation' : ''}`} onClick={() => setAt(i + 1)}>
                {i % 2 === 0 ? `${i / 2 + 1}.` : ''}{fmtSan(san)}
              </button>
            ))}
          </p>
        </div>
      )}
    </Modal>
  );
}
