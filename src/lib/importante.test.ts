import { describe, expect, it } from 'vitest';
import { importPgn, type Repertoire } from './repertoire';
import { buildTree } from './tree';
import { buildPlan, firstNew, marksOf } from './study';

const now = new Date('2026-11-23T12:00:00Z');
// Blancas: 1.e4 y luego 1...e5 2.Cf3 Cc6 3.Ab5, o 1...c5 2.Cf3 d6 3.d4.
const pgn = '1. e4 e5 (1... c5 2. Nf3 d6 3. d4) 2. Nf3 Nc6 3. Bb5 *';
function setup(mark: (rep: Repertoire) => void) {
  const rep = importPgn(pgn, 'white').repertoire!;
  mark(rep);
  const tree = buildTree(rep);
  return { tree, marks: marksOf(tree) };
}
const moveAfter = (rep: Repertoire, line: string[]) => {
  let at = rep.root;
  let m;
  for (const san of line) { m = rep.moves.get(at)!.find((x) => x.san === san)!; at = m.to; }
  return m!;
};
const sansOf = (plan: ReturnType<typeof buildPlan>) => plan.order.map((o) => o.node.children.find((c) => c.move!.ours)!.move!.san);

describe('⭐ importante y sin estudiar', () => {
  it('solo lo importante: la línea hasta la ⭐ y lo que cuelga de ella', () => {
    const { tree, marks } = setup((rep) => { moveAfter(rep, ['e4', 'c5']).important = true; });
    const plan = buildPlan(tree, new Map(), { maxDepth: 0, now, marks, onlyImportant: true });
    expect(sansOf(plan)).toEqual(['e4', 'Nf3', 'd4']); // nada de la línea de 1...e5
  });
  it('estudiando todo, lo importante va primero', () => {
    const { tree, marks } = setup((rep) => { moveAfter(rep, ['e4', 'c5']).important = true; });
    const plan = buildPlan(tree, new Map([[tree.root.epd + '|' + tree.root.children[0].epd, { epd: tree.root.epd, to: tree.root.children[0].epd, fsrs: null, due: now.toISOString(), successes: 1, failures: 0, streak: 1, seen: null }]]), { maxDepth: 0, now, marks });
    // Sin ⭐, la primera nueva sería la de 1...e5 (va antes en el libro).
    expect(firstNew(plan)!.move!.san).toBe('c5');
  });
  it('sin estudiar: se queda en el libro, pero no se pide; gana a ⭐', () => {
    const { tree, marks } = setup((rep) => {
      moveAfter(rep, ['e4', 'e5']).noStudy = true;
      moveAfter(rep, ['e4', 'e5', 'Nf3', 'Nc6']).important = true; // dentro de lo que no se estudia
    });
    const plan = buildPlan(tree, new Map(), { maxDepth: 0, now, marks });
    expect(sansOf(plan)).toEqual(['e4', 'Nf3', 'd4']);
    expect(buildPlan(tree, new Map(), { maxDepth: 0, now, marks, onlyImportant: true }).order).toEqual([]);
    expect(tree.byId.size).toBeGreaterThan(8); // el árbol sigue entero
  });
});
