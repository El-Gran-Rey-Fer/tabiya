import { describe, expect, it } from 'vitest';
import { answerCountView, positionStatsView, sumTotals } from './positionStatsView';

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

import { totalsLookup, type MoveTotals } from './positionStatsView';

describe('totalsLookup', () => {
  const t1: MoveTotals = { studyOk: 0, studyFail: 0, gameOk: 4800, gameFail: 0 };
  it('una posición con filas da los números de su jugada', () => {
    const cache = new Map([['e4pos', new Map([['k1', t1]])]]);
    expect(totalsLookup(cache, 'e4pos', 'k1')).toEqual({ unknown: false, totals: t1 });
  });
  it('posición cargada sin esa jugada: cero de verdad, no desconocido', () => {
    const cache = new Map([['e4pos', new Map<string, MoveTotals>()]]);
    expect(totalsLookup(cache, 'e4pos', 'k1')).toEqual({ unknown: false, totals: undefined });
  });
  it('error de carga o sin cargar: desconocido, nunca cero', () => {
    expect(totalsLookup(new Map([['e4pos', null]]), 'e4pos', 'k1').unknown).toBe(true);
    expect(totalsLookup(new Map(), 'e4pos', 'k1').unknown).toBe(true);
  });
});

describe('sumTotals', () => {
  it('suma las jugadas de una posición sin decir cuál', () => {
    expect(sumTotals([{ studyOk: 1, studyFail: 2, gameOk: 0, gameFail: 1 }, { studyOk: 3, studyFail: 0, gameOk: 2, gameFail: 0 }]))
      .toEqual({ studyOk: 4, studyFail: 2, gameOk: 2, gameFail: 1 });
  });
  it('sin jugadas es un cero', () => {
    expect(sumTotals([])).toEqual({ studyOk: 0, studyFail: 0, gameOk: 0, gameFail: 0 });
  });
});

describe('answerCountView', () => {
  it('sin totales o sin ninguna vez no muestra nada', () => {
    expect(answerCountView(undefined, true)).toBeNull();
    expect(answerCountView({ studyOk: 0, studyFail: 0, gameOk: 0, gameFail: 0 }, true)).toBeNull();
    expect(answerCountView({ studyOk: 0, studyFail: 0, gameOk: 2, gameFail: 0 }, false)).toBeNull();
  });
  it('solo estudio cuando las partidas están apagadas', () => {
    expect(answerCountView({ studyOk: 2, studyFail: 1, gameOk: 3, gameFail: 1 }, false)).toEqual({ ok: 2, total: 3, pct: 67 });
  });
  it('con partidas encendidas cuenta también las partidas', () => {
    expect(answerCountView({ studyOk: 2, studyFail: 1, gameOk: 3, gameFail: 1 }, true)).toEqual({ ok: 5, total: 7, pct: 71 });
  });
});
