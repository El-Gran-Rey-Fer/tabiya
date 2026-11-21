import { describe, expect, it } from 'vitest';
import { cardPositions, findDeviation, importPgn } from './repertoire';
import { fromRows, toRows } from './store';

const REP = '1. e4 e5 2. Nf3 Nc6 3. Bc4 (3. Bb5 a6) 3... Bc5 *';

describe('guardar y volver a cargar un repertorio', () => {
  const original = importPgn(REP, 'black').repertoire!;
  const rows = toRows('id', original).map(({ repertoire_id: _, ...r }) => r);
  const loaded = fromRows('black', original.root, rows);

  it('conserva todas las jugadas', () => {
    expect(rows.length).toBe(8);
    expect(cardPositions(loaded).sort()).toEqual(cardPositions(original).sort());
  });

  it('sigue detectando desviaciones igual que el original', () => {
    const game = '1. e4 e5 2. Nf3 d6 *';
    expect(findDeviation(loaded, game)).toEqual(findDeviation(original, game));
  });

  it('el FEN reconstruido sirve para pintar el tablero', () => {
    expect(loaded.positions.get(loaded.root)).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  });
});

describe('enroque guardado de dos formas', () => {
  const rep = importPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O *', 'white').repertoire!;
  const rows = toRows('id', rep).map(({ repertoire_id: _, ...r }) => r);
  const castle = rows.find((r) => r.san === 'O-O')!;
  // Una fila antigua con el enroque como "rey a g1" en vez de "rey a la torre".
  const both = [...rows, { ...castle, uci: castle.uci === 'e1h1' ? 'e1g1' : 'e1h1' }];
  const loaded = fromRows('white', rep.root, both);

  it('se queda con una sola jugada', () => {
    expect(loaded.moves.get(castle.from_epd)!.length).toBe(1);
  });
  it('enrocar en una partida no cuenta como salirse del libro', () => {
    expect(findDeviation(loaded, '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O *')).toBeUndefined();
  });
});
