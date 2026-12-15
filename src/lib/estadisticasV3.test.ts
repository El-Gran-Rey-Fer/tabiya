import { describe, expect, it } from 'vitest';
import sql from '../../supabase/migrations/20261231000000_estadisticas_v3_salidas.sql?raw';

// El cálculo vive en la migración: se comprueban las reglas que tienen que cumplir las dos funciones.

describe('migración estadisticas_v3_salidas', () => {
  it('stats_exit_split: inside cuenta como final, null queda fuera y siempre salen las tres filas', () => {
    expect(sql).toMatch(/when 'inside' then 'end'/);
    expect(sql).toMatch(/where x\.kind is not null/);
    expect(sql).toMatch(/values \('end', 1\), \('gap', 2\), \('mine', 3\)/);
    expect(sql).toMatch(/stats_games\(p_filters\)/); // mismos filtros que stats_summary, también la temporada
  });
  it('stats_progress: admite mes y devuelve los tres porcentajes sin quitar campos', () => {
    expect(sql).toMatch(/when 'month' then/);
    for (const f of ['end_pct', 'gap_pct', 'mine_pct', 'book_plies', 'games']) expect(sql).toContain(f);
    expect(sql).toMatch(/kind in \('end', 'inside'\)/);
  });
  it('solo añade o reemplaza, con permisos solo para usuarios con sesión', () => {
    expect(sql).not.toMatch(/drop (table|column)|delete from|truncate/i);
    expect(sql).toMatch(/revoke execute on function public\.stats_exit_split\(jsonb\) from public, anon/);
    expect(sql).toMatch(/security invoker/);
  });
});
