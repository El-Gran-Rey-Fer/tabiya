import { describe, expect, it } from 'vitest';
import { boardInView } from './saltoArbol';

describe('boardInView', () => {
  it('visible con el tablero arriba', () => expect(boardInView({ top: 0, bottom: 390 }, 844)).toBe(true));
  it('no visible si ha salido por arriba', () => expect(boardInView({ top: -400, bottom: 100 }, 844)).toBe(false));
  it('no visible si está bajo el borde inferior', () => expect(boardInView({ top: 900, bottom: 1290 }, 844)).toBe(false));
});
