import { describe, expect, it } from 'vitest';
import { gapsAt, rivalPositions, shareOf, type ExplorerData } from './explorer';
import { importPgn } from './repertoire';

const d: ExplorerData = { total: 1000, moves: [
  { uci: 'g8f6', san: 'Nf6', n: 400 }, { uci: 'b8c6', san: 'Nc6', n: 350 },
  { uci: 'd7d6', san: 'd6', n: 200 }, { uci: 'f7f5', san: 'f5', n: 30 },
] };

describe('explorador de Lichess', () => {
  it('porcentaje de cada jugada del rival', () => {
    expect(shareOf(d, 'Nf6')).toBeCloseTo(0.4);
    expect(shareOf(d, 'h5')).toBe(0);
    expect(shareOf({ total: 5, moves: [] }, 'Nf6')).toBeUndefined(); // pocas partidas: sin porcentaje
    expect(shareOf(undefined, 'Nf6')).toBeUndefined();
  });
  it('huecos: lo que se juega a menudo y no tienes', () => {
    expect(gapsAt(d, ['Nc6']).map((m) => m.san)).toEqual(['Nf6', 'd6']); // f5 (3 %) no cuenta
    expect(gapsAt(d, ['Nf6', 'Nc6', 'd6'])).toEqual([]);
  });
  it('solo se piden las posiciones en las que mueve el rival', () => {
    const rep = importPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 *', 'white').repertoire!;
    const epds = rivalPositions(rep);
    expect(epds.length).toBe(3); // tras 1.e4, 2.Nf3 y 3.Bb5
    expect(epds.every((e) => e.split(' ')[1] === 'b')).toBe(true);
  });
});

describe('nivel de los rivales', () => {
  const t = (k: string, o?: Record<string, unknown>) => `${k}${o ? JSON.stringify(o) : ''}`;
  it('se describe como tramo, "o más" o todos', async () => {
    const { levelLabel, ALL_SPEEDS } = await import('./explorer');
    expect(levelLabel({ ratings: [1800, 2000], speeds: ALL_SPEEDS }, t)).toBe('lichess.nivel{"desde":1800,"hasta":2200,"ritmos":"lichess.todosRitmos"}');
    expect(levelLabel({ ratings: [2200, 2500], speeds: ['rapid'] }, t)).toContain('lichess.nivelDesde');
  });
  it('hace falta al menos un tramo y un ritmo', async () => {
    const { setLevel, currentLevel } = await import('./explorer');
    const before = currentLevel();
    setLevel({ ratings: [], speeds: ['blitz'] });
    expect(currentLevel()).toBe(before);
    setLevel({ ratings: [2000, 1800], speeds: ['classical', 'rapid'] });
    expect(currentLevel()).toEqual({ ratings: [1800, 2000], speeds: ['rapid', 'classical'] });
  });
});

describe('lo que no cubres', () => {
  it('huecos de todo el repertorio pesados por la frecuencia de la posición', async () => {
    const { uncoveredLines } = await import('./explorer');
    const data = (n: [string, number][]): ExplorerData => ({ total: 1000, moves: n.map(([san, c]) => ({ uci: san, san, n: c })) });
    const byEpd = new Map([['A', data([['e5', 500], ['c5', 400], ['e6', 100]])], ['B', data([['Nc6', 600], ['d6', 400]])]]);
    const reach = new Map([['a', 1], ['b', 0.2]]);
    const list = uncoveredLines(
      [{ id: 'a', epd: 'A', book: ['e5'] }, { id: 'b', epd: 'B', book: [] }],
      (e) => byEpd.get(e), (id) => reach.get(id));
    // c5: 1 × 40 % ; Nc6: 0,2 × 60 % ; e6: 1 × 10 % ; d6: 0,2 × 40 %
    expect(list.map((u) => [u.move.san, Math.round(u.freq * 1000) / 1000])).toEqual([['c5', 0.4], ['Nc6', 0.12], ['e6', 0.1], ['d6', 0.08]]);
  });
});
