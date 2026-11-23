import { describe, expect, it } from 'vitest';
import { importPgn, promotedPriority, pruneFrom } from './repertoire';
import { fromRows, toRows } from './store';

const sans = (ms: { san: string }[]) => ms.map((m) => m.san).sort();

describe('borrar desde una jugada', () => {
  it('se va la jugada y todo lo que cuelga de ella', () => {
    const rep = importPgn('1. e4 e5 (1... c5 2. Nf3 d6 3. d4) 2. Nf3 Nc6 *', 'white').repertoire!;
    const c5 = rep.moves.get(rep.moves.get(rep.root)![0].to)!.find((m) => m.san === 'c5')!;
    expect(sans(pruneFrom(rep, c5))).toEqual(['Nf3', 'c5', 'd4', 'd6']);
  });
  it('lo que también se alcanza por otro orden de jugadas se queda', () => {
    // 1.e4 e5 2.Nf3 Nc6 y 1.Nf3 Nc6 2.e4 e5 llegan a la misma posición; de ahí cuelga 3.Bb5.
    const rep = importPgn('1. e4 (1. Nf3 Nc6 2. e4 e5) 1... e5 2. Nf3 Nc6 3. Bb5 *', 'white').repertoire!;
    const nf3 = rep.moves.get(rep.root)!.find((m) => m.san === 'Nf3')!;
    const gone = pruneFrom(rep, nf3);
    expect(sans(gone)).toEqual(['Nc6', 'Nf3', 'e4', 'e5']); // la rama de 1.Nf3, no 3.Bb5
    expect(gone.some((m) => m.san === 'Bb5')).toBe(false);
  });
});

describe('orden de las jugadas', () => {
  it('el del PGN se guarda y se recupera (la primera, la principal)', () => {
    const rep = importPgn('1. e4 (1. d4) (1. c4) *', 'white').repertoire!;
    const rows = toRows('r', rep).map(({ repertoire_id: _, ...r }) => r);
    // Aunque lleguen en otro orden (la base de datos los devuelve por jugada), sale el del PGN.
    const back = fromRows('white', rep.root, [...rows].sort((a, b) => a.uci.localeCompare(b.uci)));
    expect(back.moves.get(rep.root)!.map((m) => m.san)).toEqual(['e4', 'd4', 'c4']);
  });
  it('promover pone la jugada por delante de todas', () => {
    const rep = importPgn('1. e4 (1. d4) (1. c4) *', 'white').repertoire!;
    const rows = toRows('r', rep).map(({ repertoire_id: _, ...r }) => r);
    const loaded = fromRows('white', rep.root, rows);
    const c4 = loaded.moves.get(rep.root)!.find((m) => m.san === 'c4')!;
    const p = promotedPriority(loaded, c4);
    const after = fromRows('white', rep.root, rows.map((r) => (r.uci === c4.uci ? { ...r, priority: p } : r)));
    expect(after.moves.get(rep.root)!.map((m) => m.san)).toEqual(['c4', 'e4', 'd4']);
  });
});
