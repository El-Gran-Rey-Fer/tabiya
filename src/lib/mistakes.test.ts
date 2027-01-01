import { describe, expect, it } from 'vitest';
import { toMistake } from './mistakes';

describe('errores del Inicio', () => {
  it('pasa la fila de la base de datos a la tarjeta, sin la jugada del repertorio', () => {
    const m = toMistake({ epd: 'e', color: 'white', played: 'd3', ply: 7, times: 4, last_at: '2027-01-01T00:00:00Z', repertoire_id: 'r', repeated: true });
    expect(m).toEqual({ epd: 'e', color: 'white', played: 'd3', ply: 7, times: 4, lastAt: '2027-01-01T00:00:00Z', repertoireId: 'r', repeated: true });
    expect(Object.keys(m)).not.toContain('expected');
  });
});
