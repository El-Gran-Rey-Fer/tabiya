import { describe, expect, it } from 'vitest';
import { cardPositions, importPgn } from './repertoire';
import { gamePositions } from './games';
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

  it('conserva las jugadas de cada posición, en el mismo orden', () => {
    const shape = (r: typeof original) => [...r.moves].map(([from, list]) => [from, list.map((m) => `${m.san}>${m.to}`)]).sort();
    expect(shape(loaded)).toEqual(shape(original));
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
  it('esa jugada llega a la misma posición que enrocar en una partida (no sería salirse del libro)', () => {
    const game = gamePositions('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O *').epds;
    expect(loaded.moves.get(castle.from_epd)![0].to).toBe(game.at(-1));
  });
});
