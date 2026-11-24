import { beforeAll, describe, expect, it } from 'vitest';
import { loadOpenings } from './openings';
import { bookMoves, openingsTable, periodLabelOf, score } from './stats';
import { importPgn } from './repertoire';
import { buildTree } from './tree';

const tree = buildTree(importPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 (3... d6) *', 'white').repertoire!);
const at = (id: string) => tree.byId.get(id)!.epd;
const RUY = at('e2e4 e7e5 g1f3 b8c6 f1b5');

describe('aperturas', () => {
  beforeAll(() => loadOpenings());
  it('las salidas del libro se agrupan por el nombre de la apertura, según el árbol de su repertorio', () => {
    const row = (epd: string, games: number, win: number) => ({ repertoire_id: 'r', epd, games, win, draw: 0, loss: games - win, elo_sum: 1700 * games, elo_n: games });
    const t = openingsTable([row(RUY, 2, 1), row(at('e2e4 e7e5 g1f3 b8c6'), 1, 1), row('no existe', 1, 0)], (id) => (id === 'r' ? tree : undefined));
    expect(t[0].name).toMatch(/Ruy Lopez|Spanish/i);
    expect(t[0]).toMatchObject({ games: 2, win: 1, loss: 1, eloN: 2 });
    // Lo que no está en el árbol, o de un repertorio que no se ha cargado, va a "sin nombre".
    expect(t.reduce((n, o) => n + o.games, 0)).toBe(4);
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
