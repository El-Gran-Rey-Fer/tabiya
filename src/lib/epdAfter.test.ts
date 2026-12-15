import { describe, expect, it } from 'vitest';
import { epdAfter } from './repertoire';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';

function play(sans: string[]): string {
  let e = START;
  for (const s of sans) {
    const n = epdAfter(e, s);
    if (!n) throw new Error(`ilegal ${s}`);
    e = n;
  }
  return e;
}

describe('epdAfter', () => {
  it('juega una jugada desde un EPD sin contadores', () => {
    expect(epdAfter(START, 'e4')).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -');
  });
  it('detecta la transposición Ac4 a la Italiana de cuatro caballos', () => {
    const a = play(['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6', 'Bc4']);
    const b = play(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Nc3']);
    expect(a).toBe(b);
  });
  it('un SAN ilegal da undefined', () => {
    expect(epdAfter(START, 'e5')).toBeUndefined();
    expect(epdAfter(START, 'Qh5')).toBeUndefined();
  });
  it('un EPD inválido da undefined', () => {
    expect(epdAfter('basura', 'e4')).toBeUndefined();
  });
});
