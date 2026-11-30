import { describe, expect, it } from 'vitest';
import { decideOpen } from './openAt';
import { dedupeRepertoires } from './store';

const R = (id: string, name = id) => ({ id, name });

describe('a qué repertorio se abre una posición', () => {
  it('con un solo repertorio, se abre directamente (aunque haya pista)', () => {
    expect(decideOpen([R('a')], 'h')).toEqual({ kind: 'open', id: 'a' });
  });
  it('con varios, se elige', () => {
    expect(decideOpen([R('a'), R('b')], 'a')).toEqual({ kind: 'pick', list: [R('a'), R('b')] });
  });
  it('sin ninguno (o si falla), se usa la pista; sin pista, nada', () => {
    expect(decideOpen([], 'h')).toEqual({ kind: 'open', id: 'h' });
    expect(decideOpen([], null)).toEqual({ kind: 'none' });
    expect(decideOpen([])).toEqual({ kind: 'none' });
  });
});

describe('repertorios candidatos de una posición', () => {
  it('se quitan los repetidos (la posición sale como origen y como destino) y se ordenan por nombre', () => {
    const l = dedupeRepertoires([R('2', 'Siciliana'), R('1', 'Alapin'), R('2', 'Siciliana'), R('1', 'Alapin'), R('3', 'Ñandú')]);
    expect(l.map((r) => r.name)).toEqual(['Alapin', 'Ñandú', 'Siciliana']);
  });
  it('dos con el mismo nombre se quedan los dos', () => {
    expect(dedupeRepertoires([R('b', 'Igual'), R('a', 'Igual')]).map((r) => r.id)).toEqual(['a', 'b']);
  });
});
