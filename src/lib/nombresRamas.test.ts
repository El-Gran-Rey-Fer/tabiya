import { describe, expect, it } from 'vitest';
import { Chess } from 'chessops/chess';
import { branchChainFor, branchNameFor, epd, type Repertoire } from './repertoire';
import { withBranchName } from './edit';
import { fromRows, toNameRows } from './store';

const root = epd(Chess.default());
const rep = (names?: Map<string, string>): Repertoire => ({ color: 'white', root, positions: new Map([[root, 'x']]), moves: new Map(), names });

describe('branchNameFor', () => {
  it('sin nombres no devuelve nada', () => {
    expect(branchNameFor(rep(), [root, 'a', 'b'])).toBeUndefined();
  });
  it('un nombre en la raíz vale para todo el camino', () => {
    expect(branchNameFor(rep(new Map([[root, 'Principal']])), [root, 'a', 'b'])).toBe('Principal');
  });
  it('gana el nombre más profundo del camino', () => {
    const r = rep(new Map([[root, 'Principal'], ['a', 'Morra'], ['b', 'Morra rechazado']]));
    expect(branchNameFor(r, [root, 'a'])).toBe('Morra');
    expect(branchNameFor(r, [root, 'a', 'b', 'c'])).toBe('Morra rechazado');
  });
  it('un camino sin ninguna posición con nombre no devuelve nada', () => {
    expect(branchNameFor(rep(new Map([['z', 'Otra']])), [root, 'a', 'b'])).toBeUndefined();
  });
});

describe('branchChainFor', () => {
  it('sin nombres, cadena vacía', () => {
    expect(branchChainFor(rep(), [root, 'a'])).toEqual([]);
  });
  it('un nombre', () => {
    expect(branchChainFor(rep(new Map([['a', 'Italiana']])), [root, 'a', 'b'])).toEqual(['Italiana']);
  });
  it('tres niveles, de la raíz a aquí', () => {
    const r = rep(new Map([[root, 'e4'], ['a', 'Italiana'], ['c', 'Fegatello']]));
    expect(branchChainFor(r, [root, 'a', 'b', 'c'])).toEqual(['e4', 'Italiana', 'Fegatello']);
  });
  it('sin repetidos consecutivos ni vacíos', () => {
    const r = rep(new Map([['a', 'Italiana'], ['b', 'Italiana'], ['c', ''], ['d', 'Fegatello']]));
    expect(branchChainFor(r, [root, 'a', 'b', 'c', 'd'])).toEqual(['Italiana', 'Fegatello']);
  });
});

describe('withBranchName', () => {
  it('pone, cambia y borra con vacío', () => {
    const r0 = rep();
    const r1 = withBranchName(r0, 'a', '  Morra ');
    expect(r1.names?.get('a')).toBe('Morra');
    expect(r0.names).toBeUndefined();
    const r2 = withBranchName(r1, 'a', 'Morra rechazado');
    expect(r2.names?.get('a')).toBe('Morra rechazado');
    expect(r1.names?.get('a')).toBe('Morra');
    const r3 = withBranchName(r2, 'a', '   ');
    expect(r3.names).toBeUndefined();
  });
});

describe('carga con nombres', () => {
  it('fromRows lee los nombres', () => {
    const r = fromRows('white', root, [], [], [{ epd: 'a', name: 'Morra' }]);
    expect(r.names?.get('a')).toBe('Morra');
  });
  it('una copia local sin names sigue cargando', () => {
    const r = fromRows('white', root, [], []);
    expect(r.names).toBeUndefined();
    expect(branchNameFor(r, [root])).toBeUndefined();
  });
  it('toNameRows ignora nombres vacíos', () => {
    expect(toNameRows('id', new Map([['a', 'X'], ['b', ' ']]))).toEqual([{ repertoire_id: 'id', epd: 'a', name: 'X' }]);
  });
});
