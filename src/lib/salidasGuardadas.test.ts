import { beforeEach, describe, expect, it, vi } from 'vitest';
import sql from '../../supabase/migrations/20261221000000_salidas_guardadas.sql?raw';

const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { normalizeExitsBatch, normalizeStats, refreshGameExits, statsSummary, type StatsSummary } from './gamesStore';

beforeEach(() => { rpc.mockReset(); resetExitBatchSize(); });

describe('salidas del libro guardadas', () => {
  it('refreshGameExits llama a la RPC y devuelve la tanda (calculadas, quedan, reinicio)', async () => {
    rpc.mockResolvedValue({ data: { computed: 7, remaining: 3, restart: false }, error: null });
    expect(await refreshGameExits()).toEqual({ computed: 7, remaining: 3, restart: false });
    expect(rpc).toHaveBeenCalledWith('refresh_game_exits', { p_limit: 300 });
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

import { EXIT_BATCH_MIN, EXIT_BATCH_START, isStatementTimeout, reduceExitBatch } from './exitBatch';
import { MAX_EXIT_ROUNDS } from './statsLayout';
import { resetExitBatchSize } from './gamesStore';

describe('tandas de salidas: reducción por timeout', () => {
  beforeEach(() => { resetExitBatchSize(); });

  it('reduceExitBatch baja a la mitad sin pasar del mínimo, y null si ya está al mínimo', () => {
    expect(reduceExitBatch(300)).toBe(150);
    expect(reduceExitBatch(40)).toBe(25);
    expect(reduceExitBatch(EXIT_BATCH_MIN)).toBeNull();
  });

  it('isStatementTimeout reconoce el mensaje y el código 57014', () => {
    expect(isStatementTimeout({ message: 'canceling statement due to statement timeout' })).toBe(true);
    expect(isStatementTimeout({ code: '57014', message: 'x' })).toBe(true);
    expect(isStatementTimeout(new Error('otra cosa'))).toBe(false);
  });

  it('MAX_EXIT_ROUNDS cubre muchas partidas con tandas iniciales', () => {
    expect(MAX_EXIT_ROUNDS).toBe(200);
    expect(MAX_EXIT_ROUNDS * EXIT_BATCH_START).toBeGreaterThanOrEqual(60000);
  });

  it('refreshGameExits pide la tanda inicial, reintenta con la mitad tras un timeout y recuerda el tamaño', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'canceling statement due to statement timeout', code: '57014' } });
    rpc.mockResolvedValueOnce({ data: { computed: 150, remaining: 10, restart: false }, error: null });
    rpc.mockResolvedValueOnce({ data: { computed: 10, remaining: 0, restart: false }, error: null });
    expect(await refreshGameExits()).toEqual({ computed: 150, remaining: 10, restart: false });
    expect(rpc).toHaveBeenNthCalledWith(1, 'refresh_game_exits', { p_limit: 300 });
    expect(rpc).toHaveBeenNthCalledWith(2, 'refresh_game_exits', { p_limit: 150 });
    await refreshGameExits();
    expect(rpc).toHaveBeenNthCalledWith(3, 'refresh_game_exits', { p_limit: 150 });
  });

  it('refreshGameExits lanza si el timeout llega con la tanda al mínimo', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'statement timeout' } });
    await expect(refreshGameExits()).rejects.toMatchObject({ message: 'statement timeout' });
    expect(rpc).toHaveBeenLastCalledWith('refresh_game_exits', { p_limit: EXIT_BATCH_MIN });
  });
});
