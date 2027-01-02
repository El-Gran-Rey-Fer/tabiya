import { describe, expect, it } from 'vitest';
import { todayMistakes, toMistake } from './mistakes';

describe('errores del Inicio', () => {
  it('pasa la fila de la base de datos a la tarjeta, sin la jugada del repertorio', () => {
    const m = toMistake({ epd: 'e', color: 'white', played: 'd3', ply: 7, times: 4, last_at: '2027-01-01T00:00:00Z', repertoire_id: 'r', repeated: true, hit_at: null });
    expect(m).toEqual({ epd: 'e', color: 'white', played: 'd3', ply: 7, times: 4, lastAt: '2027-01-01T00:00:00Z', repertoireId: 'r', repeated: true, hitAt: null });
    expect(Object.keys(m)).not.toContain('expected');
  });

  it('el acertado hoy sigue, marcado; el acertado otro día ya no sale', () => {
    const now = new Date(2027, 0, 2, 10).getTime();
    const base = toMistake({ epd: 'a', color: 'white', played: 'd3', ply: 7, times: 2, last_at: null, repertoire_id: null, repeated: true, hit_at: null });
    const list = [base,
      { ...base, epd: 'hoy', hitAt: new Date(2027, 0, 2, 0, 5).toISOString() },
      { ...base, epd: 'ayer', hitAt: new Date(2027, 0, 1, 23, 55).toISOString() }];
    expect(todayMistakes(list, now).map((m) => [m.epd, m.done])).toEqual([['a', false], ['hoy', true]]);
  });
});
