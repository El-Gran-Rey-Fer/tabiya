// "Dónde pierdes puntos" (migración 20261320). Aquí, las reglas del archivo; el comportamiento (clave, reparto,
// mínimo, orden...) lo prueba tools/pruebas-fugas.sql sobre un PostgreSQL de verdad.
import { describe, expect, it } from 'vitest';
import sql from '../../supabase/migrations/20261320000000_fugas_de_puntos.sql?raw';

describe('migración de fugas de puntos', () => {
  const code = sql.replace(/^--.*$/gm, '');
  it('solo añade funciones nuevas, con permisos y recarga del esquema', () => {
    expect(code).not.toMatch(/\bdrop\b|\bdelete from\b|\btruncate\b|\balter\b/i);
    expect([...code.matchAll(/create or replace function public\.(\w+)/g)].map((m) => m[1]))
      .toEqual(['rep_key_positions', 'games_exit_rows', 'games_leaks', 'games_head']);
    expect(code.match(/^security invoker$/gm)?.length).toBe(4);
    expect(code.match(/^set search_path = ''$/gm)?.length).toBe(4);
    expect(code.match(/revoke execute on function .* from public, anon;/g)?.length).toBe(4);
    expect(sql.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });
  it('mínimo de 5 partidas y tres por lista', () => {
    expect(code).toContain('having count(*) >= 5');
    expect(code).toContain('k.rn <= 3');
  });
});
