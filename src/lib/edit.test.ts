import { describe, expect, it } from 'vitest';
import { withAdded, withMark, withNote, withoutMoves, withPriorities } from './edit';
import type { RepMove, Repertoire } from './repertoire';

const mv = (from: string, to: string, priority = 0, extra: Partial<RepMove> = {}): RepMove => ({ from, to, san: to, uci: `${from}${to}`, ours: true, priority, ...extra });
const base = (): Repertoire => ({
  color: 'white', root: 'r', positions: new Map([['r', 'r 0 1'], ['a', 'a 0 1']]),
  moves: new Map([['r', [mv('r', 'a', 2), mv('r', 'b', 1)]]]),
});

describe('cambios en memoria de un repertorio', () => {
  it('añade jugadas en su sitio por prioridad y no toca el original', () => {
    const rep = base();
    const out = withAdded(rep, [mv('r', 'c', 5), mv('a', 'd', 1)]);
    expect(out.moves.get('r')!.map((m) => m.to)).toEqual(['c', 'a', 'b']);
    expect(out.moves.get('a')!.map((m) => m.to)).toEqual(['d']);
    expect(out.positions.has('d')).toBe(true);
    expect(rep.moves.get('r')!.length).toBe(2);
  });

  it('no duplica una jugada que ya estaba', () => {
    expect(withAdded(base(), [mv('r', 'a', 9)]).moves.get('r')!.length).toBe(2);
  });

  it('quita jugadas y las posiciones que se quedan sin ninguna', () => {
    const rep = withAdded(base(), [mv('a', 'd', 1)]);
    const out = withoutMoves(rep, [mv('a', 'd'), mv('r', 'a')]);
    expect(out.moves.get('r')!.map((m) => m.to)).toEqual(['b']);
    expect(out.moves.has('a')).toBe(false);
  });

  it('cambia prioridades y reordena (promover)', () => {
    const out = withPriorities(base(), [mv('r', 'b', 3)]);
    expect(out.moves.get('r')!.map((m) => m.to)).toEqual(['b', 'a']);
  });

  it('marca importante o sin estudiar solo en esa jugada', () => {
    const out = withMark(base(), mv('r', 'b'), { important: true });
    expect(out.moves.get('r')!.map((m) => !!m.important)).toEqual([false, true]);
    expect(withMark(out, mv('r', 'b'), { noStudy: true }).moves.get('r')![1]).toMatchObject({ important: true, noStudy: true });
  });

  it('guarda la nota y una nota vacía la quita', () => {
    const con = withNote(base(), 'a', { text: ' plan ', shapes: [] });
    expect(con.notes!.get('a')).toEqual({ text: 'plan', shapes: [] });
    expect(withNote(con, 'a', { text: '  ', shapes: [] }).notes).toBeUndefined();
  });
});
