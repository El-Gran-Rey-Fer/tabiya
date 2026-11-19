import { beforeAll, describe, expect, it } from 'vitest';
import { loadOpenings } from './openings';
import { hardest, repertoireStats, score } from './stats';
import type { StoredGame } from './gamesStore';

const g = (over: Partial<StoredGame> & { dev?: Partial<NonNullable<StoredGame['deviation']>> | null }): StoredGame => ({
  id: Math.random().toString(), pgn: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *', played_at: '2025-01-01', played_ts: null, speed: 'rapid',
  user_color: 'white', account: 'yo', opponent: 'x', opponent_elo: 1700, result: '1-0', source: 'pgn', source_id: null,
  ...over,
  deviation: over.dev === null ? null : { repertoire_id: 'r', kind: 'mine', ply: 5, epd: 'E', expected: ['Bc4'], played: 'Bb5', bookPlies: 4, ...over.dev },
});

describe('estadísticas', () => {
  beforeAll(() => loadOpenings());
  it('agrupa desviaciones, resultados y aperturas', () => {
    const s = repertoireStats([
      g({ result: '1-0' }),
      g({ result: '0-1', opponent_elo: 1900 }),
      g({ dev: { kind: 'gap', epd: 'G', played: 'd6', ply: 4, expected: ['Nc6'] }, result: '1/2-1/2' }),
      g({ dev: null }),
    ]);
    expect(s.total.games).toBe(3);
    expect(s.kinds).toEqual({ mine: 2, gap: 1, end: 0, inside: 0 });
    expect(s.mine[0].tally.games).toBe(2);
    expect(s.mine[0].played.get('Bb5')).toBe(2);
    expect(s.gaps[0].played.get('d6')).toBe(1);
    expect(score(s.total)).toBe(50);
    expect(s.openings[0].name).toMatch(/Ruy Lopez|Spanish/i);
  });
  it('las posiciones que más cuestan', () => {
    const c = (epd: string, ok: number, ko: number) => ({ epd, fsrs: null, due: null, successes: ok, failures: ko, streak: 0 });
    const h = hardest(new Map([['a', c('a', 5, 1)], ['b', c('b', 1, 3)], ['c', c('c', 0, 1)]]));
    expect(h.map((x) => x.card.epd)).toEqual(['b', 'a']);
  });
});
