import { describe, expect, it } from 'vitest';
import { toggleSource } from './getMoreFilter';

const ALL = ['andres-guerrero', 'lichess'];

describe('toggleSource', () => {
  it('desactiva una fuente activa', () => {
    expect(toggleSource(ALL, 'lichess', ALL)).toEqual(['andres-guerrero']);
  });

  it('no deja desactivar la última fuente', () => {
    expect(toggleSource(['lichess'], 'lichess', ALL)).toEqual(['lichess']);
  });

  it('activa de nuevo respetando el orden de las fuentes', () => {
    expect(toggleSource(['lichess'], 'andres-guerrero', ALL)).toEqual(ALL);
  });
});
