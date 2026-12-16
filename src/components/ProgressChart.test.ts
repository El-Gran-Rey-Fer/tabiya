import { describe, expect, it } from 'vitest';
import { rangoEje } from './ProgressChart';

describe('rangoEje', () => {
  it('sin datos usa 0 a 100', () => {
    expect(rangoEje([])).toEqual({ min: 0, max: 100 });
  });

  it('ajusta el eje al rango real de los datos, con margen', () => {
    const r = rangoEje([40, 45, 50]);
    expect(r.min).toBeGreaterThan(0);
    expect(r.min).toBeLessThan(40);
    expect(r.max).toBeGreaterThan(50);
    expect(r.max).toBeLessThan(100);
  });

  it('valores iguales dan un rango pequeño alrededor del valor', () => {
    const r = rangoEje([55, 55]);
    expect(r.max - r.min).toBeGreaterThanOrEqual(2);
    expect(r.min).toBeLessThanOrEqual(55);
    expect(r.max).toBeGreaterThanOrEqual(55);
  });

  it('no sale de 0 ni de 100', () => {
    expect(rangoEje([1, 2]).min).toBe(0);
    expect(rangoEje([98, 100]).max).toBe(100);
  });
});
