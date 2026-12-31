import { beforeEach, describe, expect, it, vi } from 'vitest';
import { extendFromHistory, grade, type CardRow, type HistoryDay } from './srs';

const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
const saveReview = vi.fn(async (..._a: unknown[]) => {});
vi.mock('./store', async (orig) => ({ ...(await orig<typeof import('./store')>()), saveReview: (...a: unknown[]) => saveReview(...a) }));
let pending = 0;
vi.mock('./local', async (orig) => ({ ...(await orig<typeof import('./local')>()), queued: vi.fn(async () => new Array(pending).fill({})) }));
const { extendDueFromHistory } = await import('./gamesStore');

const day = (d: number) => new Date(Date.UTC(2025, 0, 1 + d, 12));
const hits = (n: number): HistoryDay[] => Array.from({ length: n }, (_, i) => [day(i).toISOString(), false, true]);
/** Tarjeta estudiada tres veces después de todas esas partidas: su plazo es corto. */
function card(): CardRow {
  let c = grade(undefined, 'e', true, day(400), 't');
  for (const d of [401, 403]) c = grade(c, 'e', true, day(d));
  return c;
}

describe('plazo con todo el historial', () => {
  it('las partidas anteriores al último repaso alargan el plazo, sin tocar lo demás', () => {
    const c = card();
    const out = extendFromHistory(c, [...hits(365), [day(403).toISOString(), false, true]])!;
    expect(out.fsrs!.scheduled_days).toBeGreaterThan(c.fsrs!.scheduled_days * 5);
    expect(new Date(out.due!).getTime()).toBe(day(403).getTime() + out.fsrs!.scheduled_days * 86400e3);
    expect(out.fsrs!.last_review).toEqual(c.fsrs!.last_review);
    expect([out.successes, out.failures, out.streak]).toEqual([c.successes, c.failures, c.streak]);
  });

  it('repetirlo no vuelve a cambiar nada', () => {
    const h = hits(365);
    expect(extendFromHistory(extendFromHistory(card(), h)!, h)).toBeNull();
  });

  it('nunca acorta: con poco historial se queda como está', () => {
    expect(extendFromHistory(card(), hits(1))).toBeNull();
  });

  it('un fallo reciente en el historial cuenta', () => {
    const c = card();
    const failed: HistoryDay[] = [...hits(365), [day(402).toISOString(), true, true]];
    expect(extendFromHistory(c, failed)).toBeNull();
  });

  it('no toca una tarjeta que viene de fallar ni un historial que acaba en fallo', () => {
    expect(extendFromHistory({ ...card(), streak: 0 }, hits(365))).toBeNull();
    expect(extendFromHistory(card(), [...hits(365), [day(403).toISOString(), true, false]])).toBeNull();
  });
});

describe('recalcular los plazos guardados', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
    rpc.mockReset(); saveReview.mockClear();
  });

  it('recorre las páginas, guarda sin historial y con la fecha de la tarjeta, y solo una vez', async () => {
    const h = { repertoire_id: 'a', updated_at: day(403).toISOString(), card: card(), days: hits(365) };
    rpc.mockResolvedValueOnce({ data: { next: 'k', cards: [h] }, error: null }).mockResolvedValueOnce({ data: { next: null, cards: [] }, error: null });
    await extendDueFromHistory(false);
    expect(rpc).toHaveBeenNthCalledWith(2, 'card_histories', { p_after: 'k', p_limit: 200 });
    expect(saveReview).toHaveBeenCalledTimes(1);
    expect(saveReview.mock.calls[0][2]).toMatchObject({ log: false, at: day(403) });
    await extendDueFromHistory(false);
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it('con repasos sin subir no toca nada', async () => {
    pending = 1;
    await extendDueFromHistory(true);
    expect(rpc).not.toHaveBeenCalled();
    pending = 0;
  });

  it('si falla, se reintenta la próxima vez', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: new Error('x') }).mockResolvedValueOnce({ data: { next: null, cards: [] }, error: null });
    await expect(extendDueFromHistory(false)).rejects.toThrow();
    await extendDueFromHistory(false);
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});
