import { describe, expect, it } from 'vitest';
import { moveSound } from './sound';
import castleWav from '../../public/sounds/castle.wav?inline';

describe('sonido de cada jugada', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  it('jugada normal, captura y jaque', () => {
    expect(moveSound(start, 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', false)).toBe('move');
    expect(moveSound('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2', false)).toBe('capture');
    expect(moveSound(start, start, true)).toBe('check');
  });
  it('enroque: el rey se mueve dos columnas o a su torre', () => {
    const before = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';
    const after = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R4RK1 b kq - 1 1';
    expect(moveSound(before, after, false, ['e1', 'g1'])).toBe('castle');
    expect(moveSound(before, after, false, ['e1', 'h1'])).toBe('castle');
    expect(moveSound(before, 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R4K1R b kq - 1 1', false, ['e1', 'f1'])).toBe('move');
  });
});

describe('castle.wav', () => {
  it('dura menos de 0,15 s: sin silencio entre el golpe del rey y el de la torre', () => {
    const bin = atob(castleWav.split(',')[1]);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    const sampleRate = view.getUint32(24, true);
    const bytesPerFrame = view.getUint16(32, true); // canales por bytes de cada muestra
    const dataAt = bin.indexOf('data', 12);
    const dataBytes = view.getUint32(dataAt + 4, true);
    expect(dataBytes / bytesPerFrame / sampleRate).toBeLessThan(0.15);
  });
});
