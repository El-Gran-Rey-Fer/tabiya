import { describe, expect, it } from 'vitest';
import { moveSound } from './sound';

describe('sonido de cada jugada', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  it('jugada normal, captura y jaque', () => {
    expect(moveSound(start, 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', false)).toBe('move');
    expect(moveSound('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2', false)).toBe('capture');
    expect(moveSound(start, start, true)).toBe('check');
  });
});
