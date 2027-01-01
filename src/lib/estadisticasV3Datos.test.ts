import { describe, expect, it } from 'vitest';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import {
  delta, normGamesOverview, normLeaks, normStudyEvolution, normStudyOverview, periodLabel, seriesOf, trimLeading,
} from './estadisticasApi';
import { gapMove } from './gapMove';
import { epd, INITIAL_EPD } from './repertoire';

describe('lo que llega del servidor', () => {
  it('lo que falta es null, nunca un cero inventado', () => {
    const o = normGamesOverview({ total_games: 5, global: { games: 5, ac_pct: null, cob_pct: 70, lle: null }, reps: [{ id: 'a', name: 'X', color: 'black', games: 0, ac_pct: null, dep: 3 }] });
    expect(o.global.ac_pct).toBeNull();
    expect(o.global.lle).toBeNull();
    expect(o.reps[0]).toMatchObject({ color: 'black', cob_pct: null, lle: null, dep: 3 });
    expect(normGamesOverview(null).total_games).toBe(0);
  });
  it('study_overview y la evolución', () => {
    const o = normStudyOverview({ global: { total: 10, learned: 4, learning: 2, new: 4, due: 1, ret_n: 3, ret_pct: null }, reps: [{ id: 'r', name: 'R', color: 'white', total: 10 }] });
    expect(o.global.ret_pct).toBeNull();
    expect(o.reps[0].learned).toBe(0);
    const e = normStudyEvolution([{ rep: null, key: '2026-12', dom_pct: 50, ret_n: 9, ret_pct: null }]);
    expect(e[0]).toEqual({ rep: null, key: '2026-12', games: 9, a: 50, b: null });
  });
  it('fugas: sin repertorio es null y sin datos son dos listas vacías', () => {
    expect(normLeaks(null)).toEqual({ mine: [], gap: [] });
    const l = normLeaks({ gap: [{ rep: null, rep_name: null, color: 'black', epd: 'x', ply: 1, played: 'f4', games: 5, win: 2, loss: 3 }] });
    expect(l.gap[0]).toMatchObject({ rep: null, rep_name: '', color: 'black', draw: 0, games: 5 });
  });
});

describe('series', () => {
  const rows = [
    { rep: null, key: '2026-11', games: 1, a: 60, b: 50 }, { rep: null, key: '2026-10', games: 0, a: null, b: null },
    { rep: 'r', key: '2026-11', games: 1, a: 10, b: 20 },
  ];
  it('ordena por periodo y separa por repertorio', () => {
    const s = seriesOf(rows, null);
    expect(s.keys).toEqual(['2026-10', '2026-11']);
    expect(s.a).toEqual([null, 60]);
    expect(seriesOf(rows, 'r').a).toEqual([10]);
  });
  it('quita los periodos vacíos del principio y calcula el cambio', () => {
    expect(trimLeading([{ a: null }, { a: 3 }, { a: null }, { a: 5 }]).length).toBe(3);
    expect(delta([null, 60, null, 70])).toBe(10);
    expect(delta([null, 60])).toBeNull();
  });
  it('etiquetas del eje', () => {
    expect(periodLabel('2026-12', 'month')).toBe('Dic');
    expect(periodLabel('2026-4', 'quarter')).toBe('T4');
  });
});

describe('jugada del rival que falta', () => {
  it('construye la jugada del rival con su UCI y su posición', () => {
    const m = gapMove(INITIAL_EPD, 'e4');
    expect(m).toMatchObject({ uci: 'e2e4', san: 'e4', ours: false, from: INITIAL_EPD });
    const pos = Chess.default();
    pos.play(parseSan(pos, 'e4')!);
    expect(m?.to).toBe(epd(pos));
  });
  it('una jugada ilegal no se añade', () => {
    expect(gapMove(INITIAL_EPD, 'Cf6')).toBeUndefined();
  });
});
