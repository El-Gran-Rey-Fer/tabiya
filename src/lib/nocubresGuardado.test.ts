import { beforeEach, describe, expect, it, vi } from 'vitest';
import sql from '../../supabase/migrations/20261229000000_lo_que_no_cubres_guardado.sql?raw';

const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
import { refreshUncovered, uncoveredSummary } from './gamesStore';

const row = { epd: 'e1', san: 'e4', uci: 'e2e4', freq: 0.4, color: 'white', repertoire_id: null };

describe('lo que no cubres guardado: gamesStore', () => {
  beforeEach(() => rpc.mockReset());

  it('lee de uncovered_cached con el repertorio', async () => {
    rpc.mockResolvedValue({ data: { rows: [row], stale: false }, error: null });
    const r = await uncoveredSummary({ repertoire: 'r1' });
    expect(rpc).toHaveBeenCalledWith('uncovered_cached', { p_filters: { repertoire: 'r1' } });
    expect(r).toEqual({ rows: [row], stale: false });
  });

  it('rows null (nada guardado) se mantiene null y es stale; [] es calculado y vacío', async () => {
    rpc.mockResolvedValue({ data: { rows: null, stale: true }, error: null });
    expect(await uncoveredSummary({ repertoire: 'r2' })).toEqual({ rows: null, stale: true });
    rpc.mockResolvedValue({ data: { rows: [], stale: false }, error: null });
    expect(await uncoveredSummary({ repertoire: 'r3' })).toEqual({ rows: [], stale: false });
  });

  it('refreshUncovered hace dos llamadas, white y luego black', async () => {
    rpc.mockResolvedValue({ data: { computed: true }, error: null });
    await refreshUncovered({ repertoire: 'r1' });
    expect(rpc.mock.calls).toEqual([
      ['refresh_uncovered', { p_filters: { repertoire: 'r1', color: 'white' } }],
      ['refresh_uncovered', { p_filters: { repertoire: 'r1', color: 'black' } }],
    ]);
  });

  it('refreshUncovered no reintenta: si falla, lanza el error y para', async () => {
    rpc.mockResolvedValue({ data: null, error: new Error('canceling statement due to statement timeout') });
    await expect(refreshUncovered({})).rejects.toThrow('statement timeout');
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe('migración lo_que_no_cubres_guardado', () => {
  it('crea la tabla con RLS y políticas solo del propio usuario', () => {
    expect(sql).toContain('create table if not exists public.uncovered_cache');
    expect(sql).toContain('alter table public.uncovered_cache enable row level security');
    expect(sql.match(/create policy "[^"]+" on public\.uncovered_cache for (select|insert|update|delete)/g)).toHaveLength(4);
    expect(sql).toContain('revoke all on public.uncovered_cache from anon');
  });
  it('define las dos funciones nuevas con sus permisos y el filtro de color', () => {
    for (const f of ['refresh_uncovered', 'uncovered_cached']) {
      expect(sql).toContain(`create or replace function public.${f}(`);
      expect(sql).toContain(`revoke execute on function public.${f}(jsonb) from public, anon;`);
      expect(sql).toContain(`grant execute on function public.${f}(jsonb) to authenticated;`);
    }
    expect(sql).toContain("p_filters->>'color'");
    expect(sql).toContain("interval '12 hours'");
    expect(sql).toContain("notify pgrst, 'reload schema'");
  });
  it('se puede repetir y no usa la raya larga', () => {
    expect(sql).toContain('create table if not exists');
    expect(sql).toContain('drop policy if exists');
    expect(sql).not.toContain(String.fromCharCode(0x2014));
  });
  it('su versión no se repite', () => {
    const versions = Object.keys(import.meta.glob('../../supabase/migrations/*.sql')).map((f) => f.split('/').pop()!.split('_')[0]);
    expect(versions.filter((v) => v === '20261229000000')).toHaveLength(1);
  });
});
