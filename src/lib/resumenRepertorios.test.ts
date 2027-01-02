// Cabecera y "Tus repertorios" (migración 20261330): la diferencia en Elo, la frase y las reglas del archivo.
// El comportamiento del SQL lo prueba tools/pruebas-fugas.sql sobre un PostgreSQL de verdad.
import { describe, expect, it } from 'vitest';
import sql from '../../supabase/migrations/20261330000000_resumen_por_repertorio.sql?raw';
import { byElo, eloDiff, fraseSalidas, signed } from './estadisticasApi';

const s = (n: number, score: number, expected = 0.5) => ({ n_elo: n, pts: n * score, exp: n * expected });

describe('diferencia en Elo', () => {
  it('con menos de 30 partidas no se calcula', () => {
    expect(eloDiff(s(29, 0.2))).toBeNull();
    expect(eloDiff(s(30, 0.5))).toEqual({ value: 0, tone: 'flat' });
  });
  it('signo, decenas y color solo fuera del margen de la suerte', () => {
    // 30 partidas: el margen es 327/raíz(30), unos 60.
    expect(eloDiff(s(30, 0.45))).toEqual({ value: -30, tone: 'flat' });
    expect(eloDiff(s(30, 0.35))).toEqual({ value: -110, tone: 'bad' });
    expect(eloDiff(s(100, 0.6))).toEqual({ value: 70, tone: 'good' });
  });
  it('todo perdido o todo ganado no da infinito', () => {
    expect(eloDiff(s(30, 0))!.value).toBe(-710);
    expect(eloDiff(s(30, 1))!.value).toBe(710);
  });
  it('se escribe con signo', () => {
    expect([signed(-40), signed(20), signed(0)]).toEqual(['\u221240', '+20', '0']);
  });
  it('peor primero y las de pocas partidas al final', () => {
    const rows = [
      { name: 'pocas', games: 99, ...s(5, 0) }, { name: 'bien', games: 40, ...s(40, 0.6) }, { name: 'mal', games: 40, ...s(40, 0.4) },
    ];
    expect(byElo(rows).map((r) => r.name)).toEqual(['mal', 'bien', 'pocas']);
  });
});

describe('frase de la cabecera', () => {
  const c = (end: number, gap: number, mine: number) => ({ games: end + gap + mine, end, gap, mine });
  it('dice el trozo más grande de la barra, de cada 10 partidas', () => {
    expect(fraseSalidas(c(30, 45, 25))).toEqual({ kind: 'gap', of10: 5 });
    expect(fraseSalidas(c(20, 20, 60))).toEqual({ kind: 'mine', of10: 6 });
    expect(fraseSalidas(c(70, 20, 10))).toEqual({ kind: 'end', of10: 7 });
  });
  it('con empate, gana el rival, luego tú, luego el final', () => {
    expect(fraseSalidas(c(40, 40, 20))).toEqual({ kind: 'gap', of10: 4 });
    expect(fraseSalidas(c(40, 20, 40))).toEqual({ kind: 'mine', of10: 4 });
    expect(fraseSalidas(c(50, 25, 25))).toEqual({ kind: 'end', of10: 5 });
  });
  it('100 % se dice como 10 de cada 10', () => {
    expect(fraseSalidas(c(100, 0, 0))).toEqual({ kind: 'end', of10: 10 });
  });
});

describe('migración del resumen por repertorio', () => {
  const code = sql.replace(/^--.*$/gm, '');
  it('no borra nada; funciones con permisos y recarga del esquema', () => {
    expect(code).not.toMatch(/\bdrop\b|\bdelete from\b|\btruncate\b|\balter\b/i);
    expect([...code.matchAll(/create or replace function public\.(\w+)/g)].map((m) => m[1])).toEqual(['rep_key_positions', 'games_rep_summary']);
    expect(code.match(/^security invoker$/gm)?.length).toBe(2);
    expect(code.match(/^set search_path = ''$/gm)?.length).toBe(2);
    expect(code).toContain('revoke execute on function public.games_rep_summary(text, uuid) from public, anon;');
    expect(sql.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });
});
