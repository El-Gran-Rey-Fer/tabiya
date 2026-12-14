import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
import { studyStreak } from './gamesStore';

describe('studyStreak', () => {
  beforeEach(() => rpc.mockReset());

  it('llama a study_streak con la zona horaria del dispositivo', async () => {
    rpc.mockResolvedValue({ data: { current: 4, best: 9, today: true }, error: null });
    const s = await studyStreak();
    expect(rpc).toHaveBeenCalledWith('study_streak', { p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
    expect(s).toEqual({ current: 4, best: 9, today: true });
  });

  it('completa con valores por defecto si faltan campos', async () => {
    rpc.mockResolvedValue({ data: {}, error: null });
    expect(await studyStreak()).toEqual({ current: 0, best: 0, today: false });
  });
});
