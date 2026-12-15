import { describe, expect, it } from 'vitest';
import { nextReviewText } from './PositionStats';

const t = 'pendiente';
const now = new Date('2026-12-15T12:00:00Z');

describe('próximo repaso', () => {
  it('vencido muestra "pendiente", nunca "el año pasado"', () => {
    expect(nextReviewText(new Date('2025-01-01T00:00:00Z'), now, t)).toBe('pendiente');
    expect(nextReviewText(now, now, t)).toBe('pendiente');
  });
  it('futuro muestra el relativo', () => {
    const r = nextReviewText(new Date('2026-12-20T12:00:00Z'), now, t);
    expect(r).not.toBe('pendiente');
    expect(r.length).toBeGreaterThan(0);
  });
});
