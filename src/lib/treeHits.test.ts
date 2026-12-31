import { describe, expect, it } from 'vitest';
import { hitColor, recentPct } from './treeHits';

describe('aciertos en el árbol', () => {
  it('con menos de 3 veces no hay porcentaje', () => {
    expect(recentPct(undefined)).toBeUndefined();
    expect(recentPct([1, 0])).toBeUndefined();
    expect(recentPct([1, 0, 1])).toBeCloseTo(66.67, 1);
  });
  it('solo cuentan las últimas 10 (la más reciente primero)', () => {
    expect(recentPct([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0])).toBe(100);
    expect(recentPct([0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1])).toBe(50);
  });
  it('color: paradas exactas, mezcla entre ellas y sin datos', () => {
    expect(hitColor(undefined)).toBe('var(--hit-none)');
    expect(hitColor(0)).toBe('color-mix(in srgb, var(--hit-25) 0%, var(--hit-0))');
    expect(hitColor(50)).toBe('color-mix(in srgb, var(--hit-50) 100%, var(--hit-25))');
    expect(hitColor(90)).toBe('color-mix(in srgb, var(--hit-100) 60%, var(--hit-75))');
    expect(hitColor(100)).toBe('color-mix(in srgb, var(--hit-100) 100%, var(--hit-75))');
  });
});
