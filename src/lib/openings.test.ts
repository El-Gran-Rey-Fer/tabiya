import { describe, expect, it } from 'vitest';
import { importPgn } from './repertoire';
import { buildTree, pathTo } from './tree';
import { loadOpenings, openingName } from './openings';

describe('openingName', () => {
  it('nombra la línea y mantiene el último nombre conocido', async () => {
    await loadOpenings();
    const rep = importPgn('1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. h3 h6 *', 'white').repertoire!;
    const tree = buildTree(rep);
    const ids = [...tree.byId.keys()];
    const line = (id: string) => [tree.root.epd, ...pathTo(tree, id).map((n) => n.epd)];
    expect(openingName(line(ids[0]))).toBeUndefined(); // raíz
    expect(openingName(line(ids[2]))).toMatch(/^B20 Sicilian Defense$/);
    expect(openingName(line(ids[11]))).toMatch(/Najdorf.*Adams/);
    // 6...h6 no tiene nombre propio: se queda el anterior.
    expect(openingName(line(ids[12]))).toMatch(/Adams/);
  });
});
