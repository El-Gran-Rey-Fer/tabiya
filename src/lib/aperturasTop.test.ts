import { describe, expect, it, vi } from 'vitest';
// Cada posición cuenta como una apertura distinta: así se prueba el recorte sin depender de la base de nombres.
vi.mock('./openings', () => ({ openingName: (epds: string[]) => epds[epds.length - 1] }));
import { openingsTable } from './stats';
import { importPgn } from './repertoire';
import { buildTree } from './tree';

const tree = buildTree(importPgn('1. e4 (1. d4) (1. c4) (1. Nf3) (1. g3) (1. b3) (1. f4) (1. Nc3) (1. a3) (1. h3) (1. b4) (1. a4) *', 'white').repertoire!);
const epds = [...tree.byId.values()].map((n) => n.epd).filter((e) => e !== tree.root.epd);
const OTHER = { games: 3, win: 1, draw: 1, loss: 1, elo_sum: 4500, elo_n: 3 };
const rows = (n: number) => epds.slice(0, n).map((epd, i) => ({
  user_color: 'white' as const, repertoire_id: 'r', epd, games: 30 - i, win: 20 - i, draw: 5, loss: 5 + i, elo_sum: 1500 * (30 - i), elo_n: 30 - i,
}));
const sum = (l: { games: number }[]) => l.reduce((n, o) => n + o.games, 0);

describe('por apertura: las 10 con más partidas y el resto en "Otras"', () => {
  it('hay aperturas de sobra para la prueba', () => expect(epds.length).toBeGreaterThanOrEqual(12));

  it('con más de 10 aperturas: 10 más una sola fila "Otras" con el resto y lo que ya venía del servidor', () => {
    const input = rows(12);
    const t = openingsTable(input, () => tree, OTHER);
    expect(t).toHaveLength(11);
    expect(t.slice(0, 10).map((o) => o.games)).toEqual(input.slice(0, 10).map((r) => r.games));
    const otras = t[10];
    expect(otras.name).toBe('Otras aperturas');
    const rest = input.slice(10);
    expect(otras).toMatchObject({
      games: rest[0].games + rest[1].games + OTHER.games,
      win: rest[0].win + rest[1].win + OTHER.win,
      draw: rest[0].draw + rest[1].draw + OTHER.draw,
      loss: rest[0].loss + rest[1].loss + OTHER.loss,
      eloN: rest[0].elo_n + rest[1].elo_n + OTHER.elo_n,
      eloSum: rest[0].elo_sum + rest[1].elo_sum + OTHER.elo_sum,
    });
    // Los totales cuadran con los de entrada.
    expect(sum(t)).toBe(sum(input) + OTHER.games);
    expect(t.filter((o) => o.name === 'Otras aperturas')).toHaveLength(1);
  });

  it('con 10 o menos aperturas no se inventa "Otras" (solo sale la del servidor, si la hay)', () => {
    expect(openingsTable(rows(10), () => tree)).toHaveLength(10);
    expect(openingsTable(rows(4), () => tree)).toHaveLength(4);
    const t = openingsTable(rows(10), () => tree, OTHER);
    expect(t).toHaveLength(11);
    expect(t[10]).toMatchObject({ name: 'Otras aperturas', games: OTHER.games });
  });

  it('sin salidas de sobra ni del servidor, ninguna fila "Otras"', () => {
    const t = openingsTable(rows(12), () => tree);
    expect(t).toHaveLength(11);
    expect(t[10].games).toBe(rows(12)[10].games + rows(12)[11].games);
  });
});
