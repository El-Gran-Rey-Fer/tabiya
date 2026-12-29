// Un repaso pendiente no se pierde porque la red o la sesión fallen al subirlo.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CardRow } from './srs';

const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
const { enqueue, queued, dequeue, setLocalUser } = await import('./local');
const { flushReviews } = await import('./store');

const card = (to: string) => ({ epd: 'e', to, due: '2026-01-01', successes: 1, failures: 0, streak: 1 }) as CardRow;
const add = (to: string) => enqueue({ repertoireId: 'r', card: card(to), reviewedAt: '2026-01-01', log: null });
const fail = (status: number, code = '', message = 'error') => ({ error: { code, message }, status });

beforeEach(async () => {
  setLocalUser('u1');
  for (const q of await queued()) await dequeue(q.seq!);
  rpc.mockReset();
});

describe('flushReviews', () => {
  it.each([
    ['sin red', fail(0, '', 'TypeError: Failed to fetch')],
    ['sin sesión', fail(401, '42501', 'permission denied for function save_move_review')],
    ['servidor caído', fail(503, '', 'upstream timeout')],
    ['otro fallo', fail(404, 'PGRST202', 'function not found')],
  ])('%s: se queda en la cola', async (_n, res) => {
    rpc.mockResolvedValue(res);
    await add('a');
    await flushReviews();
    expect(await queued()).toHaveLength(1);
  });
  it('un dato que no valdrá nunca se quita, y los demás suben', async () => {
    rpc.mockResolvedValueOnce(fail(409, '23503', 'violates foreign key')).mockResolvedValue({ error: null, status: 204 });
    await add('a'); await add('b');
    await flushReviews();
    expect(await queued()).toHaveLength(0);
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});
