import { describe, expect, it } from 'vitest';
import { importPgn } from './repertoire';
import { branchStartId, buildTree, moveLabel, moveNumber, pathTo, scrollDelta, segment, isOnPath } from './tree';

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

describe('buildTree: la línea principal lleva la continuación', () => {
  // Principal: 1.e4 e5 2.Nf3 Nc6 3.Bc4; secundaria: 1.e4 e5 2.Bc4 Nc6 3.Nf3 (llega a lo mismo, a otro orden).
  // Antes, la posición tras 2.Bc4 Nc6 3.Nf3 se reclamaba al crear los hijos y podía quedársela una secundaria.
  const rep = importPgn('1. e4 e5 2. Nf3 (2. Bc4 Nc6 3. Nf3 Nf6) 2... Nc6 3. Bc4 Nf6 *', 'white').repertoire!;
  const tree = buildTree(rep);

  it('la principal despliega la posición y la secundaria apunta a ella', () => {
    const main = 'e2e4 e7e5 g1f3 b8c6 f1c4';
    const side = 'e2e4 e7e5 f1c4 b8c6 g1f3';
    expect(tree.byId.get(main)!.transposedTo).toBeUndefined();
    expect(tree.byId.get(side)!.transposedTo).toBe(main);
    expect(tree.canonical.get(tree.byId.get(main)!.epd)).toBe(main);
  });

  it('ninguna transposición apunta a una línea posterior en el árbol', () => {
    const order: string[] = [];
    const walk = (n: typeof tree.root) => { order.push(n.id); n.children.forEach(walk); };
    walk(tree.root);
    const pos = new Map(order.map((id, i) => [id, i]));
    for (const n of tree.byId.values()) {
      if (n.transposedTo !== undefined) expect(pos.get(n.transposedTo)!).toBeLessThan(pos.get(n.id)!);
    }
  });

  it('una jugada secundaria no se queda con una posición que alcanza la principal', () => {
    // La misma posición por dos órdenes de jugadas: la despliega la línea que viene antes.
    const r = importPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 (3. d4 exd4) 3... Bc5 *\n\n1. e4 e5 2. d4 exd4 3. Nf3 Nc6 *', 'white').repertoire!;
    const t = buildTree(r);
    const viaMain = t.byId.get('e2e4 e7e5 g1f3 b8c6 d2d4 e5d4')!;
    expect(viaMain.transposedTo).toBeUndefined();
    expect(t.byId.get('e2e4 e7e5 d2d4 e5d4 g1f3 b8c6')!.transposedTo).toBe('e2e4 e7e5 g1f3 b8c6 d2d4 e5d4');
  });
});

describe('branchStartId', () => {
  // 1.e4 e5 2.Nf3 Nc6 3.Bc4 / 3.Bb5 a6: bifurca tras 2...Nc6 (Bc4 frente a Bb5).
  const t = buildTree(importPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 (3. Bb5 a6) 3... Bc5 4. c3 *', 'white').repertoire!);
  const Bc4 = 'e2e4 e7e5 g1f3 b8c6 f1c4';
  it('una jugada dentro de la rama empieza en la hija de la bifurcación', () => {
    expect(branchStartId(t, `${Bc4} f8c5 c2c3`)).toBe(Bc4);
    expect(branchStartId(t, 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6')).toBe('e2e4 e7e5 g1f3 b8c6 f1b5');
  });
  it('la jugada que es el propio inicio', () => {
    expect(branchStartId(t, Bc4)).toBe(Bc4);
  });
  it('sin bifurcaciones en el camino, la primera jugada', () => {
    expect(branchStartId(t, 'e2e4 e7e5 g1f3')).toBe('e2e4');
    expect(branchStartId(t, 'e2e4')).toBe('e2e4');
  });
  it('en la raíz no hay inicio', () => {
    expect(branchStartId(t, '')).toBeUndefined();
  });
  it('moveLabel pone número de jugada', () => {
    expect(moveLabel(t, Bc4)).toBe('3.Bc4');
    expect(moveLabel(t, 'e2e4 e7e5')).toBe('1...e5');
  });
});

describe('isOnPath', () => {
  it('es el camino de la jugada actual', () => {
    expect(isOnPath('e2e4', 'e2e4')).toBe(true);
    expect(isOnPath('e2e4', 'e2e4 e7e5')).toBe(true);
    expect(isOnPath('e2e4 e7e5', 'e2e4')).toBe(false);
    expect(isOnPath('e2e4 e7e5', 'e2e4 e7e5 g1f3')).toBe(true);
    expect(isOnPath('e2e4 e7e5', 'e2e4 e7e50')).toBe(false);
    expect(isOnPath('e2e4 c7c5', 'e2e4 e7e5')).toBe(false);
  });
});
