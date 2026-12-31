import { describe, expect, it } from 'vitest';
import { parseFen } from 'chessops/fen';
import { CATALOG, LICHESS_PICKS, LICHESS_SOURCE, PARTNERS } from './partners';

const courses = CATALOG.flatMap((p) => p.courses);

describe('partners', () => {
  it('Andrés Guerrero trae sus 5 estudios', () => {
    expect(PARTNERS.find((p) => p.id === 'andres-guerrero')?.courses).toHaveLength(5);
  });

  it('los ids de estudio están bien formados (8 caracteres, y capítulo opcional)', () => {
    for (const c of courses) expect(c.study, c.title).toMatch(/^[A-Za-z0-9]{8}(\/[A-Za-z0-9]{8})?$/);
  });

  it('no hay estudios ni títulos repetidos', () => {
    expect(new Set(courses.map((c) => c.study.slice(0, 8))).size).toBe(courses.length);
    expect(new Set(courses.map((c) => c.title.toLowerCase())).size).toBe(courses.length);
  });

  it('cada partner tiene enlaces https y sin guion largo', () => {
    for (const p of PARTNERS) {
      expect(p.promo.links.length, p.id).toBeGreaterThan(0);
      for (const l of p.promo.links) expect(l.url).toMatch(/^https:\/\//);
    }
    expect(JSON.stringify(PARTNERS).includes('—')).toBe(false);
  });

  it('cada curso tiene color y una posición (FEN) válida para su mini tablero', () => {
    for (const c of courses) {
      expect(c.color, c.title).toBeDefined();
      expect(c.fen, c.title).toBeDefined();
      expect(parseFen(c.fen!).isOk, c.title).toBe(true);
    }
  });

  it('cada partner tiene marca y no choca con la fuente de Lichess', () => {
    for (const p of PARTNERS) expect(p.brand.trim().length, p.id).toBeGreaterThan(0);
    expect(PARTNERS.some((p) => p.id === LICHESS_SOURCE)).toBe(false);
  });

  it('los estudios recomendados citan a su autor, que también va en el nombre del repertorio', () => {
    expect(LICHESS_PICKS.courses).toHaveLength(4);
    for (const c of LICHESS_PICKS.courses) {
      expect(c.author, c.title).toBeTruthy();
      expect(c.title).toContain(`(${c.author})`);
    }
    expect(JSON.stringify(LICHESS_PICKS).includes('\u2014')).toBe(false);
  });

  it('la partida de la India de Rey no está', () => {
    expect(courses.some((c) => c.study.startsWith('qbFnWz1o'))).toBe(false);
  });
});
