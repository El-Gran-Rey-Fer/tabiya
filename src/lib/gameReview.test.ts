import { describe, expect, it } from 'vitest';
import { gamePositions } from './games';
import { importPgn } from './repertoire';
import { gameReview } from './gameReview';

const rep = (pgn: string, color: 'white' | 'black') => importPgn(pgn, color).repertoire!;
const at = new Date(Date.UTC(2026, 10, 5));
const run = (pgn: string, reps: { id: string; rep: ReturnType<typeof rep> }[], over: { color?: 'white' | 'black'; speed?: string } = {}) =>
  gameReview({ gameId: 'g', color: over.color ?? 'white', at, speed: over.speed, positions: gamePositions(pgn), reps });

const a = { id: 'a', rep: rep('1. e4 e5 2. Nf3 Nc6 3. Bb5 *', 'white') };

describe('partidas como repaso: gameReview', () => {
  it('acierto: cada jugada tuya que estaba en el libro, con su repertorio', () => {
    const r = run('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *', [a]);
    expect(r.hits.map((h) => h.san)).toEqual(['e4', 'Nf3', 'Bb5']);
    expect(r.hits.every((h) => h.repId === 'a' && h.at === at)).toBe(true);
    expect(r.failures).toEqual([]);
  });

  it('fallo: te sales con una jugada que no está en tu libro; las anteriores cuentan como acierto', () => {
    const r = run('1. e4 e5 2. d4 exd4 *', [a]);
    expect(r.hits.map((h) => h.san)).toEqual(['e4']);
    expect(r.failures).toHaveLength(1);
    expect(r.failures[0]).toMatchObject({ repId: 'a', played: 'd4' });
  });

  it('si el rival se sale del libro, no hay fallo ni más aciertos', () => {
    const r = run('1. e4 c5 2. Nf3 d6 *', [a]);
    expect(r.hits.map((h) => h.san)).toEqual(['e4']);
    expect(r.failures).toEqual([]);
  });

  it('transposición: salir a una posición que está en otro repertorio tuyo no es fallo', () => {
    const b = { id: 'b', rep: rep('1. d4 d5 2. c4 e6 3. Nc3 Nf6 *', 'white') };
    const trans = { id: 'a', rep: rep('1. e4 e5 2. Nf3 Nc6 *', 'white') };
    const otro = { id: 'c', rep: rep('1. e4 e5 2. Bc4 Nf6 3. d3 *', 'white') };
    // 2.Bc4 no está en 'trans', pero lleva a una posición de 'otro': no falla.
    const r = run('1. e4 e5 2. Bc4 Nf6 3. d3 *', [trans, otro, b]);
    expect(r.failures).toEqual([]);
    expect(r.hits.map((h) => h.san)).toEqual(['e4', 'Bc4', 'd3']);
    // Sin ese otro repertorio, sí es fallo.
    expect(run('1. e4 e5 2. Bc4 Nf6 *', [trans, b]).failures).toHaveLength(1);
  });

  it('bullet: se procesa igual (el ajuste de ritmos filtra al contar)', () => {
    const r = run('1. e4 e5 2. d4 exd4 *', [a], { speed: 'bullet' });
    expect(r.failures).toHaveLength(1);
    expect(r.hits.map((h) => h.san)).toEqual(['e4']);
  });

  it('con negras mira tus jugadas (las pares) y no las del rival', () => {
    const n = { id: 'n', rep: rep('1. e4 e5 2. Nf3 Nc6 *', 'black') };
    const r = run('1. e4 e5 2. Nf3 Nf6 *', [n, a], { color: 'black' });
    expect(r.hits.map((h) => h.san)).toEqual(['e5']);
    expect(r.failures).toHaveLength(1);
    expect(r.failures[0].played).toBe('Nf6');
  });

  it('un repertorio del otro color no es tu libro', () => {
    const n = { id: 'n', rep: rep('1. e4 e5 *', 'black') };
    expect(run('1. e4 e5 *', [n])).toEqual({ hits: [], failures: [] });
  });
});
