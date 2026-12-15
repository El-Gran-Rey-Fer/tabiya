import { beforeEach, describe, expect, it, vi } from 'vitest';
import { importPgn } from './repertoire';
import { gamePositions } from './games';

const state = { pending: 0, batches: 0, total: 3, fail: false, count: 3 };
const pos = gamePositions('1. e4 e5 *');
const game = (i: number) => ({ game_id: `g${i}`, user_color: 'white', speed: 'blitz', played: '2026-11-10T12:00:00Z', epds: pos.epds, sans: pos.sans });
const rpc = vi.fn(async (name: string) => {
  if (name === 'games_review_pending_count') return { data: state.count, error: null };
  if (state.fail) return { data: null, error: { message: 'boom' } };
  return { data: state.batches++ < 2 ? [game(state.batches)] : [], error: null };
});
const upsert = vi.fn(async () => ({ error: null }));
vi.mock('./supabase', () => ({ supabase: { rpc: (...a: unknown[]) => (rpc as unknown as (...x: unknown[]) => unknown)(...a), from: () => ({ upsert }) } }));
vi.mock('./useStudySettings', () => ({ readGamesCountAsReview: () => true }));
vi.mock('./local', async (orig) => ({ ...(await orig<typeof import('./local')>()), queued: vi.fn(async () => new Array(state.pending).fill({})) }));
vi.mock('./store', async (orig) => ({
  ...(await orig<typeof import('./store')>()),
  listRepertoires: vi.fn(async () => [{ id: 'a', name: 'A' }]),
  loadRepertoire: vi.fn(async () => ({ repertoire: importPgn('1. e4 e5 *', 'white').repertoire! })),
  loadCards: vi.fn(async () => new Map()),
  saveReview: vi.fn(async () => {}),
  flushReviews: vi.fn(async () => {}),
}));
const { startGamesReview, getReviewProgress, resetReviewProgress, resumeGamesReview } = await import('./gamesStore');

beforeEach(() => { resetReviewProgress(); state.batches = 0; state.pending = 0; state.fail = false; state.count = 3; rpc.mockClear(); });

describe('progreso del reprocesado de partidas', () => {
  it('pending baja por tanda y acaba en 0', async () => {
    await startGamesReview();
    expect(getReviewProgress()).toMatchObject({ pending: 0, running: false, error: null });
  });

  it('un error que no es de red queda en error', async () => {
    state.fail = true;
    await startGamesReview();
    const p = getReviewProgress();
    expect(p.error).toBe('boom');
    expect(p.running).toBe(false);
    expect(p.pending).toBe(3);
  });

  it('con la cola sin vaciar queda en pausa: sin error, parado y con pending > 0', async () => {
    state.pending = 1;
    await startGamesReview();
    expect(getReviewProgress()).toMatchObject({ pending: 3, running: false, error: null });
  });

  it('reanudar tras un error de no-red solo sirve por visibilidad, no al volver la red', async () => {
    state.fail = true;
    await startGamesReview();
    rpc.mockClear();
    await resumeGamesReview('online');
    expect(rpc).not.toHaveBeenCalled();
    state.fail = false;
    await resumeGamesReview('visible');
    expect(rpc).toHaveBeenCalled();
    expect(getReviewProgress().pending).toBe(0);
  });
});
