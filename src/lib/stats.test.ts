import { beforeAll, describe, expect, it } from 'vitest';
import { loadOpenings } from './openings';
import { bookMoves, hardest, periodLabelOf, periodOf, progress, repertoireStats, score } from './stats';
import type { StoredGame } from './gamesStore';
import { importPgn } from './repertoire';
import { buildTree } from './tree';

const tree = buildTree(importPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 (3... d6) *', 'white').repertoire!);
const at = (id: string) => tree.byId.get(id)!.epd;
const RUY = at('e2e4 e7e5 g1f3 b8c6 f1b5');

const g = (over: Partial<StoredGame> & { dev?: Partial<NonNullable<StoredGame['deviation']>> | null }): StoredGame => ({
  id: Math.random().toString(), played_at: '2025-01-01', played_ts: null, speed: 'rapid',
  user_color: 'white', account: 'yo', opponent: 'x', opponent_elo: 1700, result: '1-0', source: 'pgn', source_id: null,
  ...over,
  deviation: over.dev === null ? null : { repertoire_id: 'r', kind: 'mine', ply: 5, epd: RUY, expected: ['Bc4'], played: 'Bb5', bookPlies: 4, ...over.dev },
});

describe('estadísticas', () => {
  beforeAll(() => loadOpenings());
  it('agrupa desviaciones, resultados y aperturas', () => {
    const s = repertoireStats([
      g({ result: '1-0' }),
      g({ result: '0-1', opponent_elo: 1900 }),
      g({ dev: { kind: 'gap', epd: 'G', played: 'd6', ply: 4, expected: ['Nc6'] }, result: '1/2-1/2' }),
      g({ dev: null }),
    ], tree);
    expect(s.total.games).toBe(3);
    expect(s.kinds).toEqual({ mine: 2, gap: 1, end: 0, inside: 0 });
    expect(s.mine[0].tally.games).toBe(2);
    expect(s.mine[0].played.get('Bb5')).toBe(2);
    expect(s.gaps[0].played.get('d6')).toBe(1);
    expect(score(s.total)).toBe(50);
    expect(s.openings[0].name).toMatch(/Ruy Lopez|Spanish/i);
  });
  it('las posiciones que más cuestan', () => {
    const c = (epd: string, ok: number, ko: number) => ({ epd, to: 'T', fsrs: null, due: null, successes: ok, failures: ko, streak: 0 });
    const h = hardest(new Map([['a', c('a', 5, 1)], ['b', c('b', 1, 3)], ['c', c('c', 0, 1)]]));
    expect(h.map((x) => x.card.epd)).toEqual(['b', 'a']);
  });
});

describe('progreso', () => {
  it('periodos: trimestre, temporada (sep-ago) y año', () => {
    expect(periodOf('2025-03-15', 'quarter').label).toBe('2025 T1');
    expect(periodOf('2024-10-02', 'season').label).toBe('2024-25');
    expect(periodOf('2025-08-31', 'season').label).toBe('2024-25');
    expect(periodOf('2025-09-01', 'season').label).toBe('2025-26');
  });
  it('mejora: menos salidas propias y más jugadas en el libro', () => {
    const pts = progress([
      g({ played_at: '2022-05-01' }), g({ played_at: '2022-06-01', dev: { kind: 'gap', bookPlies: 6 } }),
      g({ played_at: '2025-05-01', dev: { kind: 'inside', bookPlies: 20 } }),
    ], 'year');
    expect(pts.map((p) => [p.label, p.minePct, p.bookMoves])).toEqual([['2022', 50, 2.5], ['2025', 0, 10]]);
  });
});

describe('etiquetas de periodo', () => {
  it('la etiqueta sale igual desde la fecha (en el navegador) que desde la clave (la del servidor)', () => {
    for (const p of ['quarter', 'season', 'year'] as const) {
      for (const d of ['2025-01-15', '2025-08-31', '2025-09-01', '2025-12-31']) {
        const { key, label } = periodOf(d, p);
        expect(periodLabelOf(key, p), `${p} ${d}`).toBe(label);
      }
    }
    // Septiembre a agosto: agosto de 2025 pertenece a la temporada 2024-25.
    expect(periodOf('2025-08-31', 'season').key).toBe('2024');
    expect(periodLabelOf('2024', 'season')).toBe('2024-25');
  });
});

describe('números de Estadísticas', () => {
  it('la puntuación cuenta solo las partidas con resultado', () => {
    // 10 partidas: 8 ganadas y 2 sin resultado. Sobre las que tienen resultado es el 100 %, no el 80 %.
    expect(score({ win: 8, draw: 0, loss: 0 })).toBe(100);
    expect(score({ win: 1, draw: 2, loss: 1 })).toBe(50);
    expect(score({ win: 0, draw: 0, loss: 0 })).toBeUndefined();
  });
  it('el libro se cuenta en jugadas completas, no en medias jugadas', () => {
    // Si te sales de media tras 12 medias jugadas, son 6 jugadas.
    expect(bookMoves(12)).toBe(6);
    expect(bookMoves(7)).toBe(3.5);
  });
});
