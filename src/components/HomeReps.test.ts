import { describe, expect, it } from 'vitest';
import { conMasPorRepasar } from './HomeReps';
import type { Progress, RepertoireSummary } from '../lib/store';

const rep = (id: string, moveCount = 10) => ({ id, name: id, color: 'white', moveCount }) as RepertoireSummary;
const p = (due: number, learned = 0): Progress => ({ due, learned, learning: 0 });

describe('repertorios del Inicio', () => {
  it('tres, primero los que más tienen por repasar y luego por aprender', () => {
    const reps = [rep('a'), rep('b'), rep('c'), rep('d', 30)];
    const progress = new Map([['a', p(0, 10)], ['b', p(5)], ['c', p(0)], ['d', p(0)]]);
    expect(conMasPorRepasar(reps, progress).map((r) => r.id)).toEqual(['b', 'd', 'c']);
  });
  it('sin nada por repasar ni aprender sigue habiendo repertorios', () => {
    expect(conMasPorRepasar([rep('a')], new Map([['a', p(0, 10)]]))).toHaveLength(1);
  });
});
