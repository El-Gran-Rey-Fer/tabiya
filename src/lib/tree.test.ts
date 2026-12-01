import { describe, expect, it } from 'vitest';
import { importPgn } from './repertoire';
import { buildTree, moveNumber, pathTo, scrollDelta, segment } from './tree';

const REP = `
1. e4 e5 2. Nf3 Nc6 3. Bc4 (3. Bb5 a6) 3... Bc5 *

1. Nf3 Nc6 2. e4 e5 3. Bc4 *
`;

describe('buildTree', () => {
  const tree = buildTree(importPgn(REP, 'black').repertoire!);

  it('despliega cada posición una sola vez y marca la transposición', () => {
    const t = tree.byId.get('g1f3 b8c6 e2e4 e7e5')!;
    expect(t.transposedTo).toBe('e2e4 e7e5 g1f3 b8c6');
    expect(t.children).toEqual([]);
  });

  it('agrupa las jugadas seguidas hasta la bifurcación', () => {
    const first = tree.root.children[0];
    expect(segment(first).map((n) => n.move!.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    const branch = segment(first).at(-1)!;
    expect(branch.children.map((n) => n.move!.san)).toEqual(['Bc4', 'Bb5']);
  });

  it('reconstruye el camino a un nodo', () => {
    expect(pathTo(tree, 'e2e4 e7e5 g1f3').map((n) => n.move!.san)).toEqual(['e4', 'e5', 'Nf3']);
  });
});

describe('moveNumber', () => {
  it('numera desde la posición inicial', () => {
    expect(moveNumber(1, false)).toEqual({ number: 1, white: true });
    expect(moveNumber(4, false)).toEqual({ number: 2, white: false });
  });
  it('numera si el repertorio empieza con negras', () => {
    expect(moveNumber(1, true)).toEqual({ number: 1, white: false });
    expect(moveNumber(2, true)).toEqual({ number: 2, white: true });
  });
});

describe('scrollDelta', () => {
  const box = { top: 100, bottom: 300 };
  it('no mueve nada si la jugada ya se ve', () => {
    expect(scrollDelta(box, { top: 120, bottom: 140 })).toBe(0);
  });
  it('sube si la jugada queda por encima', () => {
    expect(scrollDelta(box, { top: 80, bottom: 100 })).toBe(-20);
  });
  it('baja si la jugada queda por debajo', () => {
    expect(scrollDelta(box, { top: 290, bottom: 320 })).toBe(20);
  });
});
