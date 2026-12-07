import { describe, expect, it } from 'vitest';
import { isEmptyNote, tapSquare } from './noteEdit';
import { importPgn, newNotes, shouldAddPgn } from './repertoire';

describe('tapSquare', () => {
  it('el primer toque solo recuerda la casilla', () => {
    expect(tapSquare({ shapes: [] }, 'e2', 'green')).toEqual({ shapes: [], first: 'e2' });
  });
  it('dos casillas distintas hacen una flecha y limpian la primera', () => {
    const s = tapSquare({ shapes: [], first: 'e2' }, 'e4', 'red');
    expect(s).toEqual({ shapes: [{ orig: 'e2', dest: 'e4', brush: 'red' }] });
    expect('first' in s).toBe(false);
  });
  it('la misma casilla dos veces hace un círculo', () => {
    expect(tapSquare({ shapes: [], first: 'e4' }, 'e4', 'blue')).toEqual({ shapes: [{ orig: 'e4', brush: 'blue' }] });
  });
  it('repetir una forma con el mismo color la quita', () => {
    const shapes = [{ orig: 'e2', dest: 'e4', brush: 'green' as const }, { orig: 'e4', brush: 'red' as const }];
    expect(tapSquare({ shapes, first: 'e2' }, 'e4', 'green').shapes).toEqual([shapes[1]]);
    expect(tapSquare({ shapes, first: 'e4' }, 'e4', 'red').shapes).toEqual([shapes[0]]);
  });
  it('repetir una forma con otro color le cambia el color', () => {
    const shapes = [{ orig: 'e2', dest: 'e4', brush: 'green' as const }];
    expect(tapSquare({ shapes, first: 'e2' }, 'e4', 'yellow').shapes).toEqual([{ orig: 'e2', dest: 'e4', brush: 'yellow' }]);
  });
  it('una flecha y el círculo de su origen son formas distintas', () => {
    const shapes = [{ orig: 'e2', dest: 'e4', brush: 'green' as const }];
    expect(tapSquare({ shapes, first: 'e2' }, 'e2', 'green').shapes.length).toBe(2);
  });
});

describe('isEmptyNote', () => {
  it('vacía: texto en blanco y sin formas', () => {
    expect(isEmptyNote({ text: '', shapes: [] })).toBe(true);
    expect(isEmptyNote({ text: ' \n ', shapes: [] })).toBe(true);
  });
  it('con texto o con formas no está vacía', () => {
    expect(isEmptyNote({ text: 'a', shapes: [] })).toBe(false);
    expect(isEmptyNote({ text: '', shapes: [{ orig: 'e4', brush: 'green' }] })).toBe(false);
  });
});

describe('shouldAddPgn (importador)', () => {
  const rep = importPgn('1. e4 e5 *', 'white').repertoire!;
  const withNote = importPgn('1. e4 {Plan.} e5 *', 'white').repertoire!;
  it('sin jugadas ni notas nuevas, no hay nada que añadir', () => {
    expect(shouldAddPgn(0, 0)).toBe(false);
  });
  it('se puede añadir con solo jugadas nuevas o con solo notas nuevas', () => {
    expect(shouldAddPgn(2, 0)).toBe(true);
    expect(shouldAddPgn(0, 1)).toBe(true);
  });
  it('un PGN con las mismas jugadas pero con notas nuevas habilita el botón', () => {
    expect(newNotes(rep, withNote).size).toBe(1);
    expect(shouldAddPgn(0, newNotes(rep, withNote).size)).toBe(true);
  });
});
