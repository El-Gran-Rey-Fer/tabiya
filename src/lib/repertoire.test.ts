import { describe, expect, it } from 'vitest';
import { cardPositions, findDeviation, importPgn, boardMove } from './repertoire';

// Repertorio de negras contra 1.e4 con una variante y una transposición:
// 1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5  y  1.Nf3 Nc6 2.e4 e5 (misma posición tras 2...e5)
const REP = `
[Event "Repertorio"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 (3. Bb5 a6) 3... Bc5 *

[Event "Transposición"]

1. Nf3 Nc6 2. e4 e5 *
`;

describe('importPgn', () => {
  const { repertoire, errors, games } = importPgn(REP, 'black');

  it('lee todas las partidas sin errores', () => {
    expect(errors).toEqual([]);
    expect(games).toBe(2);
  });

  it('une transposiciones en la misma posición', () => {
    const viaE4 = importPgn('1. e4 e5 2. Nf3 Nc6 *', 'black').repertoire!;
    const viaNf3 = importPgn('1. Nf3 Nc6 2. e4 e5 *', 'black').repertoire!;
    const lastE4 = [...viaE4.positions.keys()].at(-1);
    const lastNf3 = [...viaNf3.positions.keys()].at(-1);
    expect(lastE4).toBe(lastNf3);
  });

  it('marca como propias solo las jugadas de negras', () => {
    const all = [...repertoire!.moves.values()].flat();
    expect(all.filter((m) => m.ours).map((m) => m.san).sort()).toEqual(['Bc5', 'Nc6', 'Nc6', 'a6', 'e5', 'e5'].sort());
  });

  it('genera una tarjeta por posición donde me toca mover', () => {
    expect(cardPositions(repertoire!).length).toBe(6);
  });
});

describe('findDeviation', () => {
  const rep = importPgn(REP, 'black').repertoire!;

  it('detecta cuando me desvío yo', () => {
    const d = findDeviation(rep, '1. e4 e5 2. Nf3 d6 *');
    expect(d).toMatchObject({ kind: 'mine', ply: 4, expected: ['Nc6'], played: 'd6' });
  });

  it('detecta un hueco del libro cuando se desvía el rival', () => {
    const d = findDeviation(rep, '1. e4 e5 2. Nf3 Nc6 3. d4 exd4 *');
    expect(d).toMatchObject({ kind: 'gap', ply: 5, played: 'd4' });
  });

  it('no cuenta una transposición como desviación', () => {
    const d = findDeviation(rep, '1. Nf3 Nc6 2. e4 e5 3. Bc4 Bc5 4. c3 *');
    expect(d).toMatchObject({ kind: 'end', ply: 7 });
  });
});

import { detectColor, newMoves } from './repertoire';

describe('detectColor', () => {
  it('propone blancas cuando el rival es quien ramifica', () => {
    expect(detectColor('1. e4 c5 (1... e5 2. Nf3) (1... e6 2. d4) 2. Nf3 *')).toBe('white');
  });
  it('propone negras cuando las blancas ramifican', () => {
    expect(detectColor('1. e4 (1. d4 d5) (1. c4 c5) 1... c5 *')).toBe('black');
  });
  it('no propone nada si no hay variantes', () => {
    expect(detectColor('1. e4 e5 2. Nf3 *')).toBeUndefined();
  });
});

describe('newMoves', () => {
  it('cuenta solo las jugadas que faltan en el repertorio', () => {
    const base = importPgn('1. e4 e5 2. Nf3 Nc6 *', 'black').repertoire!;
    const extra = importPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 (3. Bb5 a6) 3... Bc5 *', 'black').repertoire!;
    expect(newMoves(base, extra).map((m) => m.san).sort()).toEqual(['Bb5', 'Bc4', 'Bc5', 'a6']);
  });
});

describe('boardMove', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  it('crea la jugada con SAN y de quién es', () => {
    const r = boardMove(start, 'e2', 'e4', 'white')!;
    expect(r.move.san).toBe('e4');
    expect(r.move.ours).toBe(true);
    expect(boardMove(start, 'e2', 'e5', 'white')).toBeUndefined();
  });
  it('el enroque arrastrando el rey coincide con el del PGN', () => {
    const rep = importPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O *', 'white').repertoire!;
    const castle = [...rep.moves.values()].flat().find((m) => m.san === 'O-O')!;
    const fen = rep.positions.get(castle.from)!;
    expect(boardMove(fen, 'e1', 'g1', 'white')!.move.uci).toBe(castle.uci);
  });
  it('corona a dama', () => {
    const r = boardMove('8/P6k/8/8/8/8/8/K7 w - - 0 1', 'a7', 'a8', 'white')!;
    expect(r.move.san).toBe('a8=Q');
  });
});
