import { beforeEach, describe, expect, it, vi } from 'vitest';
import sql from '../../supabase/migrations/20261221000000_salidas_guardadas.sql?raw';

const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { normalizeStats, refreshGameExits, statsSummary, type StatsSummary } from './gamesStore';

beforeEach(() => { rpc.mockReset(); });

describe('salidas del libro guardadas', () => {
  it('refreshGameExits llama a la RPC y devuelve cuántas partidas calculó', async () => {
    rpc.mockResolvedValue({ data: 7, error: null });
    expect(await refreshGameExits()).toBe(7);
    expect(rpc).toHaveBeenCalledWith('refresh_game_exits');
  });

  it('refreshGameExits lanza el error del servidor (para que la pantalla lo cuente)', async () => {
    rpc.mockResolvedValue({ data: null, error: new Error('timeout') });
    await expect(refreshGameExits()).rejects.toThrow('timeout');
  });

  it('refreshGameExits tolera una respuesta sin número', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await refreshGameExits()).toBe(0);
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
    expect(sql).not.toContain('—');
  });
});
