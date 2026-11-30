import { describe, expect, it } from 'vitest';
import { normalizeStats, type StatsSummary } from './gamesStore';

describe('estadísticas: lo que llega del servidor', () => {
  it('una salida del libro sin "lo que dice el libro" no rompe la pantalla', () => {
    const raw = {
      total: null, byColor: null, bySpeed: [], byRep: [], seasons: null, gaps: null, ends: null, openings: null,
      mine: [{ kind: 'mine', user_color: 'white', repertoire_id: 'r', epd: 'e', ply: 5, played: null, expected: null, games: 1, win: 1, draw: 0, loss: 0, last: null }],
    } as unknown as StatsSummary;
    const d = normalizeStats(raw);
    expect(d.mine[0].expected).toEqual([]);
    expect(d.mine[0].played).toEqual({});
    expect(d.total.games).toBe(0);
    expect(d.byColor).toEqual([]);
    expect(d.gaps).toEqual([]);
    expect(d.ends).toEqual([]);
    expect(d.openings).toEqual([]);
    expect(d.seasons).toEqual([]);
    // El servidor sigue mandando byRep: [] (para una app antigua); esta app lo ignora.
    expect('byRep' in d).toBe(false);
  });
});
