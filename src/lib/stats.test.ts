import { beforeAll, describe, expect, it } from 'vitest';
import { loadOpenings } from './openings';
import { bookAccuracy, bookMoves, branchNameOf, expectedScore, miniLinea, openingOf, openingsTable, overPerformance, pctOf, PERIODS, periodLabelOf, reachEnd, score } from './stats';
import { importPgn } from './repertoire';
import { buildTree } from './tree';

const tree = buildTree(importPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 (3... d6) *', 'white').repertoire!);
const at = (id: string) => tree.byId.get(id)!.epd;
const RUY = at('e2e4 e7e5 g1f3 b8c6 f1b5');

describe('aperturas', () => {
  beforeAll(() => loadOpenings());
  it('las salidas del libro se agrupan por el nombre de la apertura, según el árbol de su repertorio', () => {
    const row = (epd: string, games: number, win: number) => ({ user_color: 'white' as const, repertoire_id: 'r', epd, games, win, draw: 0, loss: games - win, elo_sum: 1700 * games, elo_n: games });
    const t = openingsTable([row(RUY, 2, 1), row(at('e2e4 e7e5 g1f3 b8c6'), 1, 1), row('no existe', 1, 0)], (id) => (id === 'r' ? tree : undefined));
    expect(t[0].name).toMatch(/Ruy Lopez|Spanish/i);
    expect(t[0]).toMatchObject({ games: 2, win: 1, loss: 1, eloN: 2 });
    // Lo que no está en el árbol, o de un repertorio que no se ha cargado, va a "sin nombre".
    expect(t.reduce((n, o) => n + o.games, 0)).toBe(4);
  });
});

describe('aperturas que no caben en la lista del servidor', () => {
  const row = { user_color: 'white' as const, repertoire_id: 'r', epd: RUY, games: 2, win: 1, draw: 0, loss: 1, elo_sum: 3400, elo_n: 2 };
  it('se juntan al final en "Otras aperturas" para que los totales cuadren', () => {
    const t = openingsTable([row], () => tree, { games: 5, win: 2, draw: 1, loss: 2, elo_sum: 8000, elo_n: 5 });
    expect(t.at(-1)).toMatchObject({ name: 'Otras aperturas', games: 5, win: 2, draw: 1, loss: 2, eloSum: 8000, eloN: 5 });
    expect(t.reduce((n, o) => n + o.games, 0)).toBe(7);
  });
  it('sin partidas de sobra no sale la fila', () => {
    const t = openingsTable([row], () => tree, { games: 0, win: 0, draw: 0, loss: 0, elo_sum: 0, elo_n: 0 });
    expect(t.some((o) => o.name === 'Otras aperturas')).toBe(false);
    expect(openingsTable([row], () => tree).length).toBe(1);
  });
});

describe('periodos', () => {
  it('la etiqueta sale de la clave que da el servidor: mes (AAAA-MM) y trimestre', () => {
    expect(periodLabelOf('2025-03', 'month')).toBe('mar 25');
    expect(periodLabelOf('2026-12', 'month')).toBe('dic 26');
    expect(periodLabelOf('2025-1', 'quarter')).toBe('2025 T1');
  });
  it('solo quedan mes y trimestre (sin temporada ni año)', () => {
    expect(PERIODS).toEqual(['month', 'quarter']);
  });
});

describe('tarjetas: puntos, esperados por Elo y precisión', () => {
  const card = { games: 10, win: 5, draw: 2, loss: 3, with_book: 10, mine: 2, end: 4, own_ok: 18, elo_games: 10, elo_pts: 6, elo_exp: 5.4 };
  it('puntos esperados: con el mismo Elo medio punto; 400 puntos más, un 91 %', () => {
    expect(expectedScore(1500, 1500)).toBe(0.5);
    expect(expectedScore(1500, 1900)).toBeCloseTo(0.0909, 3);
    expect(expectedScore(1900, 1500)).toBeCloseTo(0.9091, 3);
  });
  it('rindes = puntos reales menos esperados, y nada sin partidas con Elo', () => {
    expect(overPerformance(card)).toBe(0.6);
    expect(overPerformance({ elo_games: 4, elo_pts: 1, elo_exp: 2.04 })).toBe(-1);
    expect(overPerformance({ elo_games: 0, elo_pts: 0, elo_exp: 0 })).toBeUndefined();
  });
  it('precisión en libro: aciertos sobre aciertos más veces que te sales tú', () => {
    expect(bookAccuracy(card)).toBe(90);
    expect(bookAccuracy({ own_ok: 0, mine: 0 })).toBeUndefined();
    expect(bookAccuracy({ own_ok: 5, mine: 5 })).toBe(50);
  });
  it('llegas al final: partidas que acaban la preparación sobre las que llevan libro', () => {
    expect(reachEnd(card)).toBe(40);
    expect(reachEnd({ end: 0, with_book: 0 })).toBeUndefined();
  });
  it('el % de puntos de una tarjeta: victoria 1, tablas medio', () => {
    expect(score(card)).toBe(60);
  });
});

describe('nombres de rama del usuario', () => {
  beforeAll(() => loadOpenings());
  it('se usa la cadena de nombres del usuario y, sin ella, el nombre de Lichess', () => {
    const rep = importPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *', 'white').repertoire!;
    const tr = buildTree(rep);
    expect(branchNameOf(rep, tr, RUY)).toBeUndefined();
    expect(openingOf(tr, RUY, rep)).toMatch(/Ruy Lopez|Spanish/i); // respaldo: Lichess
    rep.names = new Map([[at('e2e4'), 'Mi Abierta'], [at('e2e4 e7e5 g1f3 b8c6'), 'Fegatello']]);
    expect(branchNameOf(rep, tr, RUY)).toBe('Mi Abierta > Fegatello');
    expect(openingOf(tr, RUY, rep)).toBe('Mi Abierta > Fegatello');
    expect(openingOf(tr, RUY)).toMatch(/Ruy Lopez|Spanish/i); // sin repertorio, el de Lichess
  });
});

describe('números de Estadísticas', () => {
  it('la puntuación cuenta solo las partidas con resultado', () => {
    // 10 partidas: 8 ganadas y 2 sin resultado. Sobre las que tienen resultado es el 100 %, no el 80 %.
    expect(score({ win: 8, draw: 0, loss: 0 })).toBe(100);
    expect(score({ win: 1, draw: 2, loss: 1 })).toBe(50);
    expect(score({ win: 0, draw: 0, loss: 0 })).toBeUndefined();
  });
  it('el libro se cuenta en jugadas completas, no en medias jugadas', () => {
    // Si te sales de media tras 12 medias jugadas, son 6 jugadas.
    expect(bookMoves(12)).toBe(6);
    expect(bookMoves(7)).toBe(3.5);
  });
});

describe('pctOf', () => {
  it('porcentaje entero, y nada si no hay total', () => {
    expect(pctOf(1, 3)).toBe(33);
    expect(pctOf(2, 3)).toBe(67);
    expect(pctOf(0, 0)).toBeUndefined();
  });
});

describe('minigráfica de una tarjeta', () => {
  const m = (win: number, draw: number, loss: number) => ({ win, draw, loss });
  it('serie vacía o sin partidas: no hay línea', () => {
    expect(miniLinea([])).toBeNull();
    expect(miniLinea(null)).toBeNull();
    expect(miniLinea([m(0, 0, 0)])).toBeNull();
  });
  it('un punto: no hay línea', () => {
    expect(miniLinea([m(5, 0, 5)])).toBeNull();
  });
  it('varios puntos: x repartida de 0 a 100 e y de 0 a 100 % sobre 28', () => {
    expect(miniLinea([m(10, 0, 0), m(0, 0, 10), m(5, 0, 5)])).toBe('0,0 50,28 100,14');
    expect(miniLinea([m(0, 10, 0), m(10, 0, 0)])).toBe('0,14 100,0');
  });
  it('solo cuenta los 6 últimos meses con partidas', () => {
    const serie = [m(10, 0, 0), m(0, 0, 10), m(0, 0, 0), m(10, 0, 0), m(0, 0, 10), m(10, 0, 0), m(0, 0, 10), m(10, 0, 0)];
    const pts = miniLinea(serie)!.split(' ');
    expect(pts).toHaveLength(6);
    expect(pts[0]).toBe('0,28');
    expect(pts[5]).toBe('100,0');
  });
});
