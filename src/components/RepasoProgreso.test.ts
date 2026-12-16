import { describe, expect, it } from 'vitest';
import { porcentajeRepaso } from './RepasoProgreso';

describe('porcentaje del repaso de partidas', () => {
  it('4350 de 9596 aplicadas son 45 %', () => {
    expect(porcentajeRepaso(9596, 9596 - 4350)).toBe(45);
  });
  it('sin total o sin recuento no hay porcentaje', () => {
    expect(porcentajeRepaso(null, 5)).toBeNull();
    expect(porcentajeRepaso(0, 0)).toBeNull();
    expect(porcentajeRepaso(10, null)).toBeNull();
  });
  it('mitad y final: 50 % y 100 %', () => {
    expect(porcentajeRepaso(10, 5)).toBe(50);
    expect(porcentajeRepaso(10, 0)).toBe(100);
    expect(porcentajeRepaso(10, 10)).toBe(0);
  });
  it('se mantiene entre 0 y 100', () => {
    expect(porcentajeRepaso(10, 0)).toBe(100);
    expect(porcentajeRepaso(10, 12)).toBe(0);
  });
});
