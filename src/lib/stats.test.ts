import { beforeAll, describe, expect, it } from 'vitest';
import { loadOpenings } from './openings';
import { bookMoves, openingsTable, pctOf, periodLabelOf, score } from './stats';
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
  it('la etiqueta sale de la clave que da el servidor: trimestre, temporada (julio a junio) y año', () => {
    expect(periodLabelOf('2025-1', 'quarter')).toBe('2025 T1');
    expect(periodLabelOf('2024', 'season')).toBe('2024-25');
    expect(periodLabelOf('2099', 'season')).toBe('2099-00');
    expect(periodLabelOf('2025', 'year')).toBe('2025');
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
