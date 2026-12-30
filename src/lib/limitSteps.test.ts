// Los botones − y + del control de hasta dónde se estudia.
import { describe, it, expect } from 'vitest';
import { stepDepth, stepShare } from './limitSteps';

describe('pasos del límite de estudio', () => {
  it('la jugada no baja de 1 ni pasa de 99', () => {
    expect(stepDepth(8, 1)).toBe(9);
    expect(stepDepth(1, -1)).toBe(1);
    expect(stepDepth(99, 1)).toBe(99);
  });

  it('la frecuencia sube fino por abajo y grueso por arriba, y vuelve por donde vino', () => {
    expect(stepShare(1, 1)).toBe(1.5);
    expect(stepShare(5, 1)).toBe(6);
    expect(stepShare(5, -1)).toBe(4.5);
    expect(stepShare(20, -1)).toBe(19);
    expect(stepShare(20, 1)).toBe(25);
    expect(stepShare(0.5, -1)).toBe(0.5);
    expect(stepShare(100, 1)).toBe(100);
  });
});
