import { describe, expect, it } from 'vitest';
import { leerAjusteArbol } from './arbolAjustes';

describe('leerAjusteArbol', () => {
  it('sin nada guardado usa el valor por defecto', () => {
    expect(leerAjusteArbol(null, true)).toBe(true);
    expect(leerAjusteArbol(null, false)).toBe(false);
  });
  it('0 apaga y 1 enciende, con cualquier valor por defecto', () => {
    expect(leerAjusteArbol('0', true)).toBe(false);
    expect(leerAjusteArbol('1', false)).toBe(true);
    expect(leerAjusteArbol('0', false)).toBe(false);
    expect(leerAjusteArbol('1', true)).toBe(true);
  });
});
