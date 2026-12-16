import { beforeEach, describe, expect, it, vi } from 'vitest';
import sql from '../../supabase/migrations/20261241000000_totales_por_posicion.sql?raw';

const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
import { loadMoveTotalsFor } from './store';

describe('migración 20261241 (totales por posición)', () => {
  it('filtra por la posición pedida y por el usuario, con orden estable', () => {
    expect(sql).toMatch(/function public\.move_review_totals_for\(p_epd text\)/);
    expect(sql).toMatch(/and l\.epd = p_epd/);
    expect(sql).toMatch(/l\.user_id = \(select auth\.uid\(\)\)/);
    expect(sql).toMatch(/order by r\.to_epd/);
    expect(sql).toMatch(/security invoker/);
  });
  it('es repetible, aditiva y recarga el esquema', () => {
    expect(sql).not.toMatch(/\bdrop\b|\btruncate\b|\bdelete\s+from\b/i);
    expect(sql.match(/create or replace function/g)?.length).toBe(2);
    expect(sql).toMatch(/notify pgrst, 'reload schema';/);
    expect(sql).not.toContain('—');
  });
});

describe('loadMoveTotalsFor', () => {
  beforeEach(() => { rpc.mockReset(); vi.spyOn(console, 'error').mockImplementation(() => {}); });
  it('pide solo la posición y no pierde ninguna jugada aunque en total haya más de 1.000 filas', async () => {
    // 1.200 posiciones en la cuenta: la ficha solo pide una, con sus jugadas.
    rpc.mockResolvedValue({ data: [{ epd: 'p', to_epd: 'a', study_ok: 1, study_fail: 0, game_ok: 4800, game_fail: 2 }, { epd: 'p', to_epd: 'b', study_ok: 0, study_fail: 0, game_ok: 1, game_fail: 0 }], error: null });
    const m = await loadMoveTotalsFor('p');
    expect(rpc).toHaveBeenCalledWith('move_review_totals_for', { p_epd: 'p' });
    expect(m?.size).toBe(2);
    expect([...m!.values()][0].gameOk).toBe(4800);
  });
  it('con error devuelve null (sin datos) y lo registra', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    expect(await loadMoveTotalsFor('p')).toBeNull();
    expect(console.error).toHaveBeenCalled();
  });
});
