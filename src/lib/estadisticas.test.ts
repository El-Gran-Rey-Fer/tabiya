import { describe, expect, it } from 'vitest';
import { normalizeStats, type StatsSummary } from './gamesStore';

describe('estadísticas: lo que llega del servidor', () => {
  it('una salida del libro sin "lo que dice el libro" no rompe la pantalla', () => {
    const raw = {
      total: { games: 1, win: 1, draw: 0, loss: 0, elo: null, mine: 1, gap: 0, book: 4 },
      byColor: null, bySpeed: [], bySeason: null, byRep: [], seasons: null, gaps: null,
      mine: [{ kind: 'mine', repertoire_id: 'r', epd: 'e', ply: 5, played: 'Nf3', expected: null, games: 1, win: 1, draw: 0, loss: 0, last: null }],
    } as unknown as StatsSummary;
    const d = normalizeStats(raw);
    expect(d.mine[0].expected).toEqual([]);
    expect(d.byColor).toEqual([]);
    expect(d.bySeason).toEqual([]);
    expect(d.gaps).toEqual([]);
    expect(d.seasons).toEqual([]);
  });
});
