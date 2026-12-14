import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
import { studySummary } from './gamesStore';

describe('studySummary: total y sin ver', () => {
  beforeEach(() => rpc.mockReset());

  it('pasa total y unseen del servidor', async () => {
    rpc.mockResolvedValue({ data: { weeks: [], learned: 3, learning: 2, total: 10, unseen: 5, hardest: [] }, error: null });
    const s = await studySummary({ repertoire: 'rep-total-1' });
    expect(s.total).toBe(10);
    expect(s.unseen).toBe(5);
  });

  it('si el servidor aún no los manda, valen 0', async () => {
    rpc.mockResolvedValue({ data: { weeks: [], learned: 1, learning: 1, hardest: [] }, error: null });
    const s = await studySummary({ repertoire: 'rep-total-2' });
    expect(s.total).toBe(0);
    expect(s.unseen).toBe(0);
  });
});
