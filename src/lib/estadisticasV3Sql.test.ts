import { describe, expect, it } from 'vitest';
import estudio from '../../supabase/migrations/20261242000000_estadisticas_v3_estudio.sql?raw';
import partidas from '../../supabase/migrations/20261243000000_estadisticas_v3_partidas.sql?raw';
import estudiar from '../../supabase/migrations/20261244000000_estadisticas_v3_estudiar.sql?raw';
import cruce from '../../supabase/migrations/20261272000000_estadisticas_v3_rapidas_cruce.sql?raw';
import cache from '../../supabase/migrations/20261270000000_cache_posiciones_repertorio.sql?raw';
import rapidas from '../../supabase/migrations/20261271000000_estadisticas_v3_rapidas.sql?raw';

const FILES: [string, string][] = [['20261242', estudio], ['20261243', partidas], ['20261244', estudiar], ['20261271', rapidas], ['20261272', cruce]];

describe('migraciones de Estadísticas v3', () => {
  for (const [f, sql] of FILES) {
    it(`${f}: repetible, solo añade, con permisos y recarga del esquema`, () => {
      expect(sql).not.toMatch(/\bdrop (table|column)\b|\bdelete from\b|\btruncate\b/i);
      expect(sql).not.toMatch(/create function/i); // siempre "create or replace"
      expect(sql).not.toContain('—');
      expect(sql.match(/^security invoker$/gm)?.length).toBe(sql.match(/create or replace function/g)?.length);
      expect(sql).toMatch(/revoke execute on function .* from public, anon;/);
      expect(sql.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
    });
  }
});

describe('cache de posiciones de repertorio (20261270)', () => {
  it('tiene RLS, solo lectura para los usuarios, triggers de mantenimiento y backfill repetible', () => {
    expect(cache).toContain('create table if not exists public.rep_position_cache');
    expect(cache).toContain('alter table public.rep_position_cache enable row level security');
    expect(cache).toMatch(/grant select on public\.rep_position_cache to authenticated;/);
    expect(cache).not.toMatch(/grant (insert|update|delete)[^;]*rep_position_cache/i);
    for (const t of ['repertoire_moves', 'branch_names', 'repertoires']) {
      expect(cache).toMatch(new RegExp(`create trigger repcache_\\w+ after (insert|update|delete) on public\\.${t}`));
    }
    expect(cache).toContain('not exists (select 1 from public.rep_position_cache c where c.repertoire_id = r.id)');
    expect(cache).not.toContain('—');
    expect(cache.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });
  it('las funciones nuevas leen la caché y no recalculan los repertorios', () => {
    const code = (sql: string) => sql.replace(/^--.*$/gm, '');
    expect(code(rapidas)).not.toMatch(/rep_branch_map|from public\.repertoire_moves/);
    expect(code(cruce)).not.toMatch(/rep_branch_map|from public\.repertoire_moves/);
    expect(cruce).not.toContain('rp as materialized');
  });
});
