import { describe, expect, it } from 'vitest';
import { positionStatsView } from './positionStatsView';

describe('positionStatsView', () => {
  it('sin totales del servidor usa la tarjeta como estudio', () => {
    expect(positionStatsView({ successes: 4, failures: 1 }, undefined)).toEqual({ studyOk: 4, studyTotal: 5, gamesOk: 0, gamesTotal: 0, totalOk: 4, total: 5 });
  });
  it('estudio y partidas salen del historial, sin restar successes', () => {
    expect(positionStatsView({ successes: 50, failures: 9 }, { studyOk: 2, studyFail: 1, gameOk: 3, gameFail: 1 }))
      .toEqual({ studyOk: 2, studyTotal: 3, gamesOk: 3, gamesTotal: 4, totalOk: 5, total: 7 });
  });
  it('una jugada solo jugada en partidas no cuenta como estudio aunque la tarjeta tenga aciertos', () => {
    const v = positionStatsView({ successes: 100, failures: 0 }, { studyOk: 0, studyFail: 0, gameOk: 100, gameFail: 0 });
    expect(v.studyTotal).toBe(0);
    expect(v.gamesTotal).toBe(100);
  });
  it('estudio real sin partidas', () => {
    expect(positionStatsView({ successes: 5, failures: 0 }, { studyOk: 5, studyFail: 0, gameOk: 0, gameFail: 0 }).studyTotal).toBe(5);
  });
});
