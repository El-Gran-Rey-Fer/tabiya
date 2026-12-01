import { describe, expect, it } from 'vitest';
import { normalizeStats, normalizeUncovered, TOP, type StatsSummary } from './gamesStore';
import diezSql from '../../supabase/migrations/20261217000000_diez_por_seccion.sql?raw';

describe('estadísticas: lo que llega del servidor', () => {
  it('una salida del libro sin "lo que dice el libro" no rompe la pantalla', () => {
    const raw = {
      total: null, byColor: null, bySpeed: [], byRep: [], seasons: null, gaps: null, ends: null, openings: null,
      mine: [{ kind: 'mine', user_color: 'white', repertoire_id: 'r', epd: 'e', ply: 5, played: null, expected: null, games: 1, win: 1, draw: 0, loss: 0, last: null }],
    } as unknown as StatsSummary;
    const d = normalizeStats(raw);
    expect(d.mine[0].expected).toEqual([]);
    expect(d.mine[0].played).toEqual({});
    expect(d.total.games).toBe(0);
    expect(d.byColor).toEqual([]);
    expect(d.gaps).toEqual([]);
    expect(d.ends).toEqual([]);
    expect(d.openings).toEqual([]);
    expect(d.seasons).toEqual([]);
    // El servidor sigue mandando byRep: [] (para una app antigua); esta app lo ignora.
    expect('byRep' in d).toBe(false);
  });
});

describe('estadísticas: 10 por sección', () => {
  const spot = (i: number) => ({ kind: 'mine', user_color: 'white', repertoire_id: 'r', epd: `e${i}`, ply: 5, played: { e4: 1 }, expected: ['d4'], games: 100 - i, win: 1, draw: 0, loss: 0, last: null });
  const many = (n: number) => Array.from({ length: n }, (_, i) => spot(i));
  const raw = (n: number) => ({ mine: many(n), gaps: many(n), ends: many(n), counts: { mine: 250, gaps: 130, ends: n } }) as unknown as StatsSummary;

  it('recorta a 10 aunque el servidor mande 100, conservando las más repetidas y sin tocar counts', () => {
    const d = normalizeStats(raw(100));
    for (const list of [d.mine, d.gaps, d.ends]) {
      expect(list).toHaveLength(TOP);
      expect(list.map((s) => s.epd)).toEqual(many(10).map((s) => s.epd));
    }
    expect(d.counts).toEqual({ mine: 250, gaps: 130, ends: 100 });
  });
  it('deja intactas las listas de 10 o menos', () => {
    expect(TOP).toBe(10);
    expect(normalizeStats(raw(10)).mine).toHaveLength(10);
    expect(normalizeStats(raw(3)).gaps).toHaveLength(3);
    expect(normalizeStats(raw(0)).ends).toEqual([]);
  });
  it('lo que no cubres: las 10 de mayor frecuencia', () => {
    const rows = Array.from({ length: 24 }, (_, i) => ({ epd: `e${i}`, san: 'e4', uci: 'e2e4', freq: 1 - i / 100, color: 'white' as const, repertoire_id: null }));
    expect(normalizeUncovered(rows).map((r) => r.epd)).toEqual(rows.slice(0, 10).map((r) => r.epd));
    expect(normalizeUncovered(rows.slice(0, 7))).toHaveLength(7);
    expect(normalizeUncovered(null)).toEqual([]);
  });

  describe('migración diez_por_seccion', () => {
    it('limita a 10 (nada de 100 ni de 12) en las dos funciones', () => {
      expect(diezSql).toContain('create or replace function public.stats_summary');
      expect(diezSql).toContain('create or replace function public.uncovered_summary');
      expect(diezSql.match(/limit 10\b(?!0)/g)?.length).toBe(5); // mine, gaps, ends y los dos de lo que no cubres
      expect(diezSql).not.toMatch(/limit 100\b/);
      expect(diezSql).not.toMatch(/limit 12\b/);
      expect(diezSql).toContain('las 10 más repetidas');
    });
    it('mantiene los permisos y su versión es la mayor de todas', () => {
      for (const f of ['stats_summary', 'uncovered_summary']) {
        expect(diezSql).toContain(`revoke execute on function public.${f}(jsonb) from public, anon;`);
        expect(diezSql).toContain(`grant execute on function public.${f}(jsonb) to authenticated;`);
      }
      const versions = Object.keys(import.meta.glob('../../supabase/migrations/*.sql')).map((f) => f.split('/').pop()!.split('_')[0]).sort();
      expect(versions.at(-1)).toBe('20261217000000');
      expect(versions.filter((v) => v === '20261217000000')).toHaveLength(1);
    });
  });
});
