import { describe, expect, it } from 'vitest';
import { branchCounts } from './branchCounts';
import { buildTree } from './tree';
import { cardKey, type CardRow } from './srs';
import type { RepMove, Repertoire } from './repertoire';

const mv = (from: string, to: string, uci: string, ours: boolean): RepMove => ({ from, to, san: uci, uci, ours });
// a -e2e4(nuestra)-> b -e7e5(rival)-> c -g1f3(nuestra)-> d ; b -c7c5(rival)-> e -g1f3(nuestra)-> f
const rep: Repertoire = {
  name: 't', color: 'white', root: 'a',
  moves: new Map([
    ['a', [mv('a', 'b', 'e2e4', true)]],
    ['b', [mv('b', 'c', 'e7e5', false), mv('b', 'e', 'c7c5', false)]],
    ['c', [mv('c', 'd', 'g1f3', true)]],
    ['e', [mv('e', 'f', 'g1f3', true)]],
  ]),
} as unknown as Repertoire;
const tree = buildTree(rep);
const studied = (epd: string, to: string) => ({ epd, to, fsrs: null, due: '2026-12-01T00:00:00Z', successes: 1, failures: 0, streak: 1 }) as CardRow;

describe('branchCounts', () => {
  it('cuenta solo jugadas tuyas, con la actual incluida', () => {
    const c = branchCounts(tree, 'e2e4', new Map(), new Set());
    expect(c).toEqual({ total: 3, studied: 0, played: 0 });
  });
  it('estudiadas y jugadas en partida', () => {
    const cards = new Map([[cardKey('a', 'b'), studied('a', 'b')], [cardKey('c', 'd'), studied('c', 'd')]]);
    const played = new Set([cardKey('a', 'b'), cardKey('e', 'f')]);
    expect(branchCounts(tree, 'e2e4', cards, played)).toEqual({ total: 3, studied: 2, played: 2 });
  });
  it('una jugada del rival como base no se cuenta, pero sí las tuyas de debajo', () => {
    expect(branchCounts(tree, 'e2e4 e7e5', new Map(), new Set([cardKey('b', 'c')]))).toEqual({ total: 1, studied: 0, played: 0 });
  });
  it('con el ajuste apagado (conjunto vacío) no hay partidas', () => {
    expect(branchCounts(tree, '', new Map(), new Set()).played).toBe(0);
  });
  it('una base que no existe da cero', () => {
    expect(branchCounts(tree, 'zz', new Map(), new Set())).toEqual({ total: 0, studied: 0, played: 0 });
  });
});
