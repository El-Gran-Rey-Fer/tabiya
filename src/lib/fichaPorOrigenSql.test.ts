import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// La función SQL no se ejecuta en vitest: se comprueban las reglas que debe cumplir su texto.
const sql = readFileSync('supabase/migrations/20261237000000_ficha_por_origen.sql', 'utf8');

describe('move_review_totals (migración 20261237)', () => {
  it('el estudio antiguo sin to_epd se atribuye por la jugada única del repertorio', () => {
    expect(sql).toMatch(/coalesce\(l\.to_epd, u\.to_epd\)/);
    expect(sql).toMatch(/having count\(distinct m\.to_epd\) = 1/);
    expect(sql).toMatch(/m\.repertoire_id = l\.repertoire_id/);
  });
  it('una fila game sin to_epd nunca se atribuye ni cuenta', () => {
    expect(sql).toMatch(/l\.source <> 'game'/);
    expect(sql).toMatch(/where r\.to_epd is not null/);
  });
  it('estudio es todo lo que no es game y solo lee lo del usuario', () => {
    expect(sql).toMatch(/r\.source <> 'game' and r\.grade <> 'again'/);
    expect(sql).toMatch(/l\.user_id = \(select auth\.uid\(\)\)/);
    expect(sql).not.toContain('—');
  });
});
