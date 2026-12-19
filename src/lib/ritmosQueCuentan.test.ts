import { describe, expect, it } from 'vitest';
import { DEFAULT_COUNTED_SPEEDS } from './useStudySettings';
import { DEFAULT_LICHESS } from './gamesStore';

const sql = Object.values(import.meta.glob('../../supabase/migrations/20261252000000_ritmos_que_cuentan.sql', { query: '?raw', import: 'default', eager: true }))[0] as string;

describe('ritmos que cuentan', () => {
  it('por defecto cuentan todos menos bullet, y se descargan todos', () => {
    expect(DEFAULT_COUNTED_SPEEDS).toEqual(['blitz', 'rapid', 'classical', 'correspondence']);
    expect(DEFAULT_LICHESS.speeds).toContain('bullet');
    expect(DEFAULT_LICHESS.speeds).toHaveLength(5);
  });

  it('la migración usa los mismos ritmos por defecto y filtra al contar en las dos funciones de totales', () => {
    expect(sql).toContain("array['blitz', 'rapid', 'classical', 'correspondence']");
    expect(sql.match(/l\.game_speed = any\(\(select public\.counted_game_speeds\(\)\)\)/g)).toHaveLength(2);
    expect(sql).toContain("notify pgrst, 'reload schema'");
  });

  it('el ritmo se guarda sin duplicar el repaso (mismo id)', () => {
    expect(sql).toMatch(/on conflict \(id\) do update set game_speed/);
    expect(sql).toMatch(/l\.game_speed is null and excluded\.game_speed is not null/);
  });
});
