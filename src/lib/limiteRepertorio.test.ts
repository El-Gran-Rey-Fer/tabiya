// Límite de estudio: el propio de cada repertorio o el general.
import { describe, it, expect } from 'vitest';
import { limitFor, withRepLimit, type StudySettings } from './useStudySettings';

const base = { limit: 'depth', maxDepth: 8, minSharePct: 1, byRep: {} } as unknown as StudySettings;

describe('límite por repertorio', () => {
  it('sin valor propio usa el general, también cuando este cambia', () => {
    expect(limitFor(base, 'a')).toEqual({ limit: 'depth', maxDepth: 8, minSharePct: 1 });
    expect(limitFor({ ...base, maxDepth: 15 }, 'a').maxDepth).toBe(15);
  });

  it('cada repertorio recuerda lo suyo y puede volver al general', () => {
    const own = { limit: 'end', maxDepth: 8, minSharePct: 1 } as const;
    const s = { ...base, byRep: withRepLimit(base, 'a', own) };
    expect(limitFor(s, 'a')).toEqual(own);
    expect(limitFor(s, 'b').limit).toBe('depth');
    expect(limitFor({ ...s, byRep: withRepLimit(s, 'a', null) }, 'a').limit).toBe('depth');
  });
});
