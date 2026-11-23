import { describe, expect, it } from 'vitest';
import { grade, isLearned } from './srs';

describe('cuándo está aprendida', () => {
  it('al tercer acierto seguido, cada uno cuando toca', () => {
    let now = new Date('2026-11-01T10:00:00Z');
    let c = grade(undefined, 'x', true, now);
    const learned: boolean[] = [isLearned(c)];
    for (let i = 0; i < 3; i++) {
      now = new Date(c.fsrs!.due);
      c = grade(c, 'x', true, now);
      learned.push(isLearned(c));
    }
    expect(learned).toEqual([false, false, true, true]);
  });
  it('si la fallas, deja de estarlo', () => {
    let now = new Date('2026-11-01T10:00:00Z');
    let c = grade(undefined, 'x', true, now);
    for (let i = 0; i < 2; i++) { now = new Date(c.fsrs!.due); c = grade(c, 'x', true, now); }
    expect(isLearned(c)).toBe(true);
    expect(isLearned(grade(c, 'x', false, new Date(c.fsrs!.due)))).toBe(false);
  });
});
