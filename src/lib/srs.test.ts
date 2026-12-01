import { describe, expect, it } from 'vitest';
import { State } from 'ts-fsrs';
import { isLearned, LEARNED_DAYS, type CardRow } from './srs';
import sql from '../../supabase/migrations/20261218000000_aprendida_a_4_dias.sql?raw';

const card = (scheduled_days: number, state = State.Review) =>
  ({ fsrs: { state, scheduled_days } }) as unknown as CardRow;

describe('isLearned', () => {
  it('se aprende con el próximo repaso a 4 días o más', () => {
    expect(LEARNED_DAYS).toBe(4);
    expect(isLearned(card(3))).toBe(false);
    expect(isLearned(card(4))).toBe(true);
    expect(isLearned(card(10))).toBe(true);
  });
  it('si no está en repaso (la fallaste), no está aprendida', () => {
    expect(isLearned(card(10, State.Relearning))).toBe(false);
    expect(isLearned(undefined)).toBe(false);
  });
  it('el umbral de la base de datos es el mismo', () => {
    const limits = [...sql.matchAll(/scheduled_days'\)::numeric >= (\d+)/g)].map((m) => Number(m[1]));
    expect(limits).toHaveLength(3);
    for (const n of limits) expect(n).toBe(LEARNED_DAYS);
  });
});
