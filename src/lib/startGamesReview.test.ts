import { beforeEach, describe, expect, it, vi } from 'vitest';
import { importPgn } from './repertoire';
import { gamePositions } from './games';

const state = { pending: 1, applied: [] as unknown[], batches: 0 };
const pos = gamePositions('1. e4 e5 *');
const rpc = vi.fn(async (name?: string) => name === 'games_review_pending_count' ? { data: 1, error: null } : ({
  data: state.batches++ === 0 ? [{ game_id: 'g1', user_color: 'white', speed: 'blitz', played: '2026-11-10T12:00:00Z', epds: pos.epds, sans: pos.sans }] : [],
  error: null,
}));
const upsert = vi.fn(async (rows: unknown[]) => { state.applied.push(...rows); return { error: null }; });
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
const { startGamesReview } = await import('./gamesStore');

beforeEach(() => { state.applied = []; state.batches = 0; upsert.mockClear(); });

describe('partidas como repaso: solo se marcan aplicadas cuando el repaso ya subió', () => {
  it('con la cola sin vaciar (sin red) no marca ninguna', async () => {
    state.pending = 1;
    await startGamesReview();
    expect(upsert).not.toHaveBeenCalled();
  });

  it('con la cola vacía marca la partida con rules = 3', async () => {
    state.pending = 0;
    await startGamesReview();
    expect(state.applied).toEqual([{ game_id: 'g1', rules: 4 }]);
  });
});
