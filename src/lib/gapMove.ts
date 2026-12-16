// Jugada del rival que falta en el libro: se construye desde la posición y el SAN que jugó.
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { epd, type RepMove } from './repertoire';

/** La jugada del rival (no es nuestra) para añadirla al repertorio; undefined si no es legal en esa posición. */
export function gapMove(fromEpd: string, san: string): RepMove | undefined {
  try {
    const pos = Chess.fromSetup(parseFen(`${fromEpd} 0 1`).unwrap()).unwrap();
    const move = parseSan(pos, san);
    if (!move) return undefined;
    const uci = makeUci(move);
    pos.play(move);
    return { from: fromEpd, to: epd(pos), san, uci, ours: false };
  } catch {
    return undefined;
  }
}
