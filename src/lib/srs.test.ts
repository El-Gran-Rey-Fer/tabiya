import { describe, expect, it } from 'vitest';
import { State } from 'ts-fsrs';
import { grade, isLearned, learnedFromGame, LEARNED_DAYS, type CardRow } from './srs';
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

describe('learnedFromGame', () => {
  const at = new Date(Date.UTC(2026, 10, 10, 12));
  it('deja la tarjeta aprendida con la fecha de la partida y el plazo mínimo', () => {
    const c = learnedFromGame(undefined, 'e', 'e4', at);
    expect(isLearned(c)).toBe(true);
    expect(c.fsrs!.last_review).toEqual(at);
    expect(new Date(c.due!).getTime()).toBe(at.getTime() + LEARNED_DAYS * 86400e3);
    expect([c.successes, c.streak, c.failures]).toEqual([1, 1, 0]);
  });
  it('conserva lo visto con la flecha y es una tarjeta que FSRS sigue programando', () => {
    const c = learnedFromGame({ epd: 'e', to: 'e4', fsrs: null, due: null, successes: 0, failures: 0, streak: 0, seen: 'x' }, 'e', 'e4', at);
    expect(c.seen).toBe('x');
    expect(grade(c, 'e', true, new Date(at.getTime() + 5 * 86400e3), 'e4').fsrs!.scheduled_days).toBeGreaterThanOrEqual(LEARNED_DAYS);
  });
});
