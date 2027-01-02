import { describe, expect, it } from 'vitest';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import {
  aprendidasPorMes, monthLabel, normGamesMonths, normGamesOverview, normLeaks, normStudyMonths, normStudyOverview, sinSalirte,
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
  it('study_overview', () => {
    const o = normStudyOverview({ global: { total: 10, learned: 4, learning: 2, new: 4, due: 1, ret_n: 3, ret_pct: null }, reps: [{ id: 'r', name: 'R', color: 'white', total: 10 }] });
    expect(o.global.ret_pct).toBeNull();
    expect(o.reps[0].learned).toBe(0);
  });
  it('fugas: sin repertorio es null y sin datos son dos listas vacías', () => {
    expect(normLeaks(null)).toEqual({ mine: [], gap: [] });
    const l = normLeaks({ gap: [{ rep: null, rep_name: null, color: 'black', epd: 'x', ply: 1, played: 'f4', games: 5, win: 2, loss: 3 }] });
    expect(l.gap[0]).toMatchObject({ rep: null, rep_name: '', color: 'black', draw: 0, games: 5 });
  });
});

describe('evolución por mes', () => {
  const keys = ['2026-11', '2026-12', '2027-01'];
  it('un mes con menos de 5 partidas no tiene punto', () => {
    const m = normGamesMonths({ keys, rows: [{ rep: null, key: '2026-11', games: 4, ok: 4 }, { rep: null, key: '2027-01', games: 6, ok: 4 }, { rep: 'r', key: '2027-01', games: 5, ok: 5 }] });
    expect(sinSalirte(m, null)).toEqual([null, null, 67]);
    expect(sinSalirte(m, 'r')).toEqual([null, null, 100]);
    expect(normGamesMonths(null)).toEqual({ keys: [], rows: [] });
  });
  it('las aprendidas van en número y sin fila son 0', () => {
    const m = normStudyMonths({ keys, rows: [{ rep: null, key: '2026-12', learned: 3 }] });
    expect(aprendidasPorMes(m, null)).toEqual([0, 3, 0]);
  });
  it('etiquetas del eje', () => expect(monthLabel('2026-12')).toBe('Dic'));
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
