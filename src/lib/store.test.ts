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
