// Los botones − y + del control de hasta dónde se estudia.
import { describe, it, expect } from 'vitest';
import { shareText, stepDepth, stepShare } from './limitSteps';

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
    expect(stepShare(0.5, -1)).toBe(0.4);
    expect(stepShare(1, -1)).toBe(0.9);
    expect(stepShare(0.1, -1)).toBe(0.09);
    expect(stepShare(0.01, -1)).toBe(0.01);
    expect(stepShare(100, 1)).toBe(100);
  });

  it('el % que entra sale con decimales y coma', () => {
    expect(shareText(5, 1697, 'es-ES')).toBe('0,29');
    expect(shareText(1, 8, 'es-ES')).toBe('12,5');
    expect(shareText(0, 8, 'es-ES')).toBe('0');
  });
});
