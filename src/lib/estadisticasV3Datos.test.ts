import { describe, expect, it } from 'vitest';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import {
  delta, normGamesOverview, normHeat, normStudyEvolution, normStudyOverview, normToStudy, periodLabel, seriesOf, trimLeading,
} from './estadisticasApi';
import { gapMove } from './gapMove';
import { heatMax, heatTree } from './heatTree';
import { buildTree } from './tree';
import { epd, INITIAL_EPD, type Repertoire } from './repertoire';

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
  it('to_study y heat', () => {
    expect(normToStudy({}).games).toEqual([]);
    const h = normHeat({ total: 3, nodes: [{ epd: 'a', n: 2 }] });
    expect(h.nodes.get('a')).toBe(2);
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

describe('árbol de calor', () => {
  const rep = (): Repertoire => {
    const pos = Chess.default();
    const from = epd(pos);
    const mv = (san: string) => { const p = Chess.default(); const m = parseSan(p, san)!; return { p, m }; };
    const a = mv('e4'); const b = mv('d4');
    const rows = [a, b].map(({ p, m }, i) => { const f = epd(Chess.default()); const san = i ? 'd4' : 'e4'; p.play(m); return { from: f, to: epd(p), san, uci: i ? 'd2d4' : 'e2e4', ours: true }; });
    return { color: 'white', root: from, moves: new Map([[from, rows]]), notes: new Map(), names: new Map() } as unknown as Repertoire;
  };
  it('solo las posiciones con partidas, de más a menos, y abre el primer nivel', () => {
    const r = rep();
    const tree = buildTree(r);
    const [e4, d4] = r.moves.get(r.root)!;
    const nodes = heatTree(tree, new Map([[e4.to, 3], [d4.to, 9]]));
    expect(nodes.map((n) => n.san)).toEqual(['d4', 'e4']);
    expect(heatMax(nodes)).toBe(9);
    expect(heatTree(tree, new Map([[e4.to, 3]])).map((n) => n.san)).toEqual(['e4']);
    expect(heatTree(tree, new Map())).toEqual([]);
    expect(heatTree(tree, new Map([[e4.to, 3]]), 0)).toEqual([]);
  });
});
