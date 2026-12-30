// Las cifras de "entran X de Y jugadas".
import { describe, it, expect } from 'vitest';
import { countWithin, type CountSource } from './limitCount';
import { importPgn } from './repertoire';
import { rivalPositions } from './explorer';
import { marksOf } from './study';
import { buildTree } from './tree';

const repertoire = importPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 *', 'white').repertoire!;
const tree = buildTree(repertoire);
const source: CountSource = { tree, marks: marksOf(tree), rival: rivalPositions(repertoire) };

describe('cuántas jugadas entran', () => {
  it('hasta una jugada, o todo', () => {
    expect(countWithin([source], { limit: 'depth', maxDepth: 2, minSharePct: 1 })).toEqual({ inside: 2, total: 4 });
    expect(countWithin([source], { limit: 'end', maxDepth: 2, minSharePct: 1 })).toEqual({ inside: 4, total: 4 });
  });

  it('suma varios repertorios', () => {
    expect(countWithin([source, source], { limit: 'depth', maxDepth: 1, minSharePct: 1 })).toEqual({ inside: 2, total: 8 });
  });
});
