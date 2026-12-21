import { describe, expect, it } from 'vitest';
import estudio from '../../supabase/migrations/20261242000000_estadisticas_v3_estudio.sql?raw';
import partidas from '../../supabase/migrations/20261243000000_estadisticas_v3_partidas.sql?raw';
import estudiar from '../../supabase/migrations/20261244000000_estadisticas_v3_estudiar.sql?raw';
import rapidas from '../../supabase/migrations/20261271000000_estadisticas_v3_rapidas.sql?raw';

const FILES: [string, string][] = [['20261242', estudio], ['20261243', partidas], ['20261244', estudiar], ['20261271', rapidas]];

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
