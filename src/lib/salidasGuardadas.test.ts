import { beforeEach, describe, expect, it, vi } from 'vitest';
import sql from '../../supabase/migrations/20261221000000_salidas_guardadas.sql?raw';

const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { normalizeExitsBatch, normalizeStats, refreshGameExits, statsSummary, type StatsSummary } from './gamesStore';

beforeEach(() => { rpc.mockReset(); });

describe('salidas del libro guardadas', () => {
  it('refreshGameExits llama a la RPC y devuelve la tanda (calculadas, quedan, reinicio)', async () => {
    rpc.mockResolvedValue({ data: { computed: 7, remaining: 3, restart: false }, error: null });
    expect(await refreshGameExits()).toEqual({ computed: 7, remaining: 3, restart: false });
    expect(rpc).toHaveBeenCalledWith('refresh_game_exits');
  });

  it('refreshGameExits lanza el error del servidor (para que la pantalla lo cuente)', async () => {
    rpc.mockResolvedValue({ data: null, error: new Error('timeout') });
    await expect(refreshGameExits()).rejects.toThrow('timeout');
  });

  it('normalizeExitsBatch tolera una respuesta vacía, un número suelto y valores raros', () => {
    expect(normalizeExitsBatch(null)).toEqual({ computed: 0, remaining: 0, restart: false });
    expect(normalizeExitsBatch(4)).toEqual({ computed: 4, remaining: 0, restart: false });
    expect(normalizeExitsBatch({ computed: 'x', remaining: -2, restart: true })).toEqual({ computed: 0, remaining: 0, restart: true });
  });

  it('normalizeStats conserva stale (true y false) y lo deja ausente si el servidor no lo manda', () => {
    const base = { mine: [], gaps: [], ends: [] } as unknown as StatsSummary;
    expect(normalizeStats({ ...base, stale: true }).stale).toBe(true);
    expect(normalizeStats({ ...base, stale: false }).stale).toBe(false);
    expect(normalizeStats(base).stale).toBeUndefined();
  });

  it('statsSummary propaga stale desde la RPC', async () => {
    rpc.mockResolvedValue({ data: { mine: [], gaps: [], ends: [], stale: true }, error: null });
    const d = await statsSummary({ speed: 'salidas-guardadas-test' } as never);
    expect(d.stale).toBe(true);
  });

  it('la migración añade el campo stale a stats_summary y my_games lee de la caché', () => {
    expect(sql).toContain("jsonb_build_object('stale', public.exits_stale())");
    expect(sql).toMatch(/left join public\.cached_exits\(\) d on d\.game_id = g\.id/);
    expect(sql).not.toMatch(/left join public\.game_exits\(\)/);
    expect(sql).toContain('refresh_game_exits(p_limit integer default 1500)');
    expect(sql).not.toContain('—');
  });
});
