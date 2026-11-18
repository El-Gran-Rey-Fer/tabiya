import { describe, expect, it } from 'vitest';
import { importPgn, type Repertoire } from './repertoire';
import { exportPgn } from './pgnExport';

const flat = (rep: Repertoire) =>
  [...rep.moves.values()].flat().map((m) => `${m.from}|${m.uci}|${m.ours}`).sort();

describe('exportPgn', () => {
  it('vuelve a importarse igual, con variantes y transposiciones', () => {
    const pgn = '1. d4 Nf6 (1... d5 2. c4 e6 3. Nc3 Nf6) 2. c4 e6 3. Nc3 d5 4. cxd5 exd5 *';
    const rep = importPgn(pgn, 'white').repertoire!;
    const out = exportPgn(rep, 'Prueba');
    const again = importPgn(out, 'white').repertoire!;
    expect(flat(again)).toEqual(flat(rep));
    expect(out).toContain('[Event "Prueba"]');
    // La continuación de la transposición se escribe una sola vez.
    expect(out.match(/cxd5/g)).toHaveLength(1);
  });

  it('respeta una posición inicial distinta', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const pgn = `[SetUp "1"]\n[FEN "${fen}"]\n\n2. Nf3 Nc6 (2... d6 3. d4) 3. Bb5 *`;
    const rep = importPgn(pgn, 'white').repertoire!;
    const out = exportPgn(rep, 'Desde e5');
    expect(out).toContain('[FEN "');
    const again = importPgn(out, 'white').repertoire!;
    expect(again.root).toBe(rep.root);
    expect(flat(again)).toEqual(flat(rep));
  });
});
