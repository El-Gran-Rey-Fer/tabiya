import { describe, expect, it } from 'vitest';
import { readGamesCountAsReview } from './useStudySettings';

describe('partidas como repaso por defecto', () => {
  it('sin ajustes guardados está encendido', () => {
    expect(readGamesCountAsReview()).toBe(true);
  });
});
