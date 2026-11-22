import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { dequeue, enqueue, getLocal, isNetworkError, putLocal, queued, setLocalUser, withQueued } from './local';
import type { CardRow } from './srs';

const card = (epd: string, successes: number, to = 'T'): CardRow => ({ epd, to, fsrs: null, due: null, successes, failures: 0, streak: successes });

describe('copia local y cola de repasos', () => {
  it('separa por usuario y superpone lo pendiente de subir', async () => {
    setLocalUser('a');
    await putLocal('cards:r1', [['x', card('x', 1)]]);
    setLocalUser('b');
    expect(await getLocal('cards:r1')).toBeUndefined();

    setLocalUser('a');
    await enqueue({ repertoireId: 'r1', card: card('x', 2), reviewedAt: '2026-11-18T10:00:00Z', log: null });
    await enqueue({ repertoireId: 'r1', card: card('y', 1), reviewedAt: '2026-11-18T10:01:00Z', log: null });
    await enqueue({ repertoireId: 'r2', card: card('z', 1), reviewedAt: '2026-11-18T10:02:00Z', log: null });
    const q = await queued();
    expect(q.map((i) => i.card.epd)).toEqual(['x', 'y', 'z']);

    // Las tarjetas son comunes a todos los repertorios: entran las de cualquiera.
    const merged = await withQueued(new Map([['x|T', card('x', 1)], ['w|T', card('w', 5)]]));
    expect(merged.get('x|T')!.successes).toBe(2);
    expect(merged.has('y|T')).toBe(true);
    expect(merged.has('z|T')).toBe(true);

    setLocalUser('b');
    expect(await queued()).toEqual([]);
    setLocalUser('a');
    await dequeue(q[0].seq!);
    expect((await queued()).map((i) => i.card.epd)).toEqual(['y', 'z']);
  });

  it('reconoce los errores de red', () => {
    expect(isNetworkError(new TypeError('Failed to fetch'))).toBe(true);
    expect(isNetworkError({ message: 'TypeError: Load failed' })).toBe(true);
    expect(isNetworkError({ message: 'new row violates row-level security policy' })).toBe(false);
  });
});
