import { describe, expect, it } from 'vitest';
import { sanIn } from './notation';

describe('notación de las piezas', () => {
  it('inglesa: tal cual', () => {
    expect(sanIn('Nxe5+', 'en')).toBe('Nxe5+');
  });
  it('española: C A T D R, también al coronar', () => {
    expect(sanIn('Nf3', 'es')).toBe('Cf3');
    expect(sanIn('Bb5', 'es')).toBe('Ab5');
    expect(sanIn('Rad1', 'es')).toBe('Tad1');
    expect(sanIn('Qxh7#', 'es')).toBe('Dxh7#');
    expect(sanIn('Kf1', 'es')).toBe('Rf1');
    expect(sanIn('exd8=Q+', 'es')).toBe('exd8=D+');
  });
  it('columnas, peones y enroques no cambian', () => {
    expect(sanIn('bxc6', 'es')).toBe('bxc6');
    expect(sanIn('O-O-O', 'es')).toBe('O-O-O');
    expect(sanIn('O-O+', 'fig')).toBe('O-O+');
  });
  it('figuras', () => {
    expect(sanIn('Nbd7', 'fig')).toBe('♘bd7');
    expect(sanIn('Rxe8+', 'fig')).toBe('♖xe8+');
    expect(sanIn('a1=N', 'fig')).toBe('a1=♘');
  });
});
