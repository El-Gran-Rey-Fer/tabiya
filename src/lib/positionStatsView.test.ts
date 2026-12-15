import { describe, expect, it } from 'vitest';
import { positionStatsView } from './positionStatsView';

describe('positionStatsView', () => {
  it('sin partidas deja el estudio tal cual', () => {
    expect(positionStatsView({ successes: 4, failures: 1 }, undefined)).toEqual({ studyOk: 4, studyTotal: 5, gamesOk: 0, gamesTotal: 0, totalOk: 4, total: 5 });
  });
  it('resta los aciertos de partidas al estudio', () => {
    expect(positionStatsView({ successes: 5, failures: 2 }, { ok: 3, fail: 1 })).toEqual({ studyOk: 2, studyTotal: 4, gamesOk: 3, gamesTotal: 4, totalOk: 5, total: 8 });
  });
  it('partidas sin estudio', () => {
    expect(positionStatsView(undefined, { ok: 2, fail: 0 })).toEqual({ studyOk: 0, studyTotal: 0, gamesOk: 2, gamesTotal: 2, totalOk: 2, total: 2 });
  });
  it('si los aciertos de partidas superan successes no sale negativo', () => {
    expect(positionStatsView({ successes: 1, failures: 0 }, { ok: 5, fail: 0 }).studyOk).toBe(0);
  });
});
