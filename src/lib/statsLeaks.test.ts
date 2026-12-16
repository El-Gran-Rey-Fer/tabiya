import { describe, expect, it } from 'vitest';
import { LEAK_MIN_GAMES, pointsLost, topLeaks } from './stats';
import type { LeakRow } from './gamesStore';

const leak = (o: Partial<LeakRow> & { win?: number; draw?: number; loss?: number }): LeakRow => {
  const win = o.win ?? 0, draw = o.draw ?? 0, loss = o.loss ?? 0;
  return {
    kind: 'mine', user_color: 'white', epd: 'e', san: 'e4', ply: 3, repertoire_id: 'r', expected: [],
    games: win + draw + loss, win, draw, loss, lost: 0, ...o,
  };
};

describe('Para estudiar: fugas', () => {
  it('los puntos perdidos cuentan las tablas como medio punto', () => {
    expect(pointsLost({ win: 5, draw: 2, loss: 3 })).toBe(4);
  });

  it('ordena por puntos perdidos, no por partidas', () => {
    const muchas = leak({ epd: 'a', win: 20, loss: 2 });           // 22 partidas, 2 puntos perdidos
    const pocas = leak({ epd: 'b', win: 0, loss: 5 });             // 5 partidas, 5 puntos perdidos
    const medias = leak({ epd: 'c', win: 1, draw: 4, loss: 2 });   // 7 partidas, 4 puntos perdidos
    expect(topLeaks([muchas, pocas, medias]).map((x) => x.epd)).toEqual(['b', 'c', 'a']);
  });

  it('exige un mínimo de 3 partidas', () => {
    expect(LEAK_MIN_GAMES).toBe(3);
    const suelto = leak({ epd: 'a', loss: 2 });
    const justo = leak({ epd: 'b', loss: 3 });
    expect(topLeaks([suelto, justo]).map((x) => x.epd)).toEqual(['b']);
  });

  it('una salida del rival (gap) solo es fuga si se repite y cuesta puntos', () => {
    const repiteYCuesta = leak({ kind: 'gap', epd: 'a', win: 1, loss: 3 });
    const repitePeroGana = leak({ kind: 'gap', epd: 'b', win: 6 });
    const cuestaPeroSuelto = leak({ kind: 'gap', epd: 'c', loss: 2 });
    expect(topLeaks([repiteYCuesta, repitePeroGana, cuestaPeroSuelto]).map((x) => x.epd)).toEqual(['a']);
  });

  it('end, inside y null no son fuga', () => {
    const fuera = [
      { ...leak({ epd: 'a', loss: 5 }), kind: 'end' }, { ...leak({ epd: 'b', loss: 5 }), kind: 'inside' },
      { ...leak({ epd: 'c', loss: 5 }), kind: null },
    ] as unknown as LeakRow[];
    expect(topLeaks(fuera)).toEqual([]);
    expect(topLeaks([...fuera, leak({ epd: 'd', loss: 3 })]).map((x) => x.epd)).toEqual(['d']);
  });

  it('enseña solo las 3 primeras por defecto y a igualdad de puntos manda tener más partidas', () => {
    const rows = ['a', 'b', 'c', 'd'].map((epd, i) => leak({ epd, loss: 3, win: i }));
    expect(topLeaks(rows).map((x) => x.epd)).toEqual(['d', 'c', 'b']);
    expect(topLeaks(rows, 1)).toHaveLength(1);
    expect(topLeaks([])).toEqual([]);
  });
});
