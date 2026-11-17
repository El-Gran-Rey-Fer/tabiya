import { describe, expect, it } from 'vitest';
import { cardPositions, findDeviation, importPgn } from './repertoire';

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
