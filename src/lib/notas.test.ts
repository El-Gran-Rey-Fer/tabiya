import { describe, expect, it } from 'vitest';
import { epd, importPgn, newNotes, type Repertoire } from './repertoire';
import { exportPgn } from './pgnExport';
import { fromRows, toNoteRows } from './store';
import { canEditNoteIn, pausesForNote, planNotesOf, shapesToDraw } from './studyNotes';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import sql from '../../supabase/migrations/20261219000000_notas_del_plan.sql?raw';

/** EPD de la posición tras unas jugadas desde el inicio. */
function after(...sans: string[]) {
  const pos = Chess.default();
  for (const san of sans) pos.play(parseSan(pos, san)!);
  return epd(pos);
}
const START = epd(Chess.default());

describe('notas del plan: importar PGN', () => {
  it('guarda el comentario de después de una jugada como nota de la posición resultante', () => {
    const rep = importPgn('1. e4 {Ocupa el centro.} e5 *', 'white').repertoire!;
    expect(rep.notes?.get(after('e4'))).toEqual({ text: 'Ocupa el centro.', shapes: [] });
    expect(rep.notes?.size).toBe(1);
  });

  it('guarda el comentario inicial como nota de la posición inicial', () => {
    const rep = importPgn('{Plan general: desarrollar rápido.} 1. e4 e5 *', 'white').repertoire!;
    expect(rep.notes?.get(START)).toEqual({ text: 'Plan general: desarrollar rápido.', shapes: [] });
  });

  it('conserva las formas ([%cal] flechas y [%csl] círculos) y descarta el resto de etiquetas', () => {
    const rep = importPgn('1. e4 {Mira esto [%cal Gd2d4,Ra1a2] [%csl Re4] [%clk 0:03:00] [%eval 0.3]} e5 *', 'white').repertoire!;
    expect(rep.notes?.get(after('e4'))).toEqual({
      text: 'Mira esto',
      shapes: [
        { orig: 'd2', dest: 'd4', brush: 'green' },
        { orig: 'a1', dest: 'a2', brush: 'red' },
        { orig: 'e4', brush: 'red' },
      ],
    });
  });

  it('vale una nota con solo formas, y se ignoran las comentarios vacíos o solo con reloj', () => {
    const rep = importPgn('1. e4 {[%cal Gd2d4]} e5 {[%clk 0:03:00]} 2. Nf3 {} *', 'white').repertoire!;
    expect(rep.notes?.get(after('e4'))).toEqual({ text: '', shapes: [{ orig: 'd2', dest: 'd4', brush: 'green' }] });
    expect(rep.notes?.size).toBe(1);
  });

  it('sin comentarios no hay notas', () => {
    expect(importPgn('1. e4 e5 *', 'white').repertoire!.notes).toBeUndefined();
  });

  it('una transposición con dos comentarios los une con una línea en blanco, y no repite lo igual', () => {
    const pgn = '1. d4 Nf6 (1... e6 2. c4 Nf6 {Segunda.}) 2. c4 e6 {Primera.} *';
    const rep = importPgn(pgn, 'white').repertoire!;
    expect(rep.notes?.get(after('d4', 'Nf6', 'c4', 'e6'))?.text).toBe('Primera.\n\nSegunda.');
    const igual = importPgn('1. d4 Nf6 (1... e6 2. c4 Nf6 {Igual.}) 2. c4 e6 {Igual.} *', 'white').repertoire!;
    expect(igual.notes?.get(after('d4', 'Nf6', 'c4', 'e6'))?.text).toBe('Igual.');
  });

  it('las formas repetidas de una transposición no se duplican', () => {
    const pgn = '1. d4 Nf6 (1... e6 2. c4 Nf6 {[%cal Gd2d4,Yg1f3]}) 2. c4 e6 {[%cal Gd2d4]} *';
    const rep = importPgn(pgn, 'white').repertoire!;
    expect(rep.notes?.get(after('d4', 'Nf6', 'c4', 'e6'))?.shapes).toEqual([
      { orig: 'd2', dest: 'd4', brush: 'green' },
      { orig: 'g1', dest: 'f3', brush: 'yellow' },
    ]);
  });

  it('al importar a un repertorio que ya tiene nota, no se pierde lo que había y no se repite', () => {
    const base = importPgn('1. e4 {Mía. [%cal Gd2d4]} e5 *', 'white').repertoire!;
    const seguro = structuredClone(base.notes!.get(after('e4')));
    importPgn('1. e4 {Mía. [%cal Gd2d4]} e5 2. Nf3 {Nueva.} *', 'white', base);
    importPgn('1. e4 {Otra. [%csl Ye4]} e5 *', 'white', base);
    expect(base.notes?.get(after('e4'))).toEqual({
      text: `${seguro!.text}\n\nOtra.`,
      shapes: [...seguro!.shapes, { orig: 'e4', brush: 'yellow' }],
    });
    expect(base.notes?.get(after('e4', 'e5', 'Nf3'))?.text).toBe('Nueva.');
  });

  it('newNotes solo propone las posiciones donde el repertorio no tiene nota', () => {
    const base = importPgn('1. e4 {Mía.} e5 *', 'white').repertoire!;
    const incoming = importPgn('1. e4 {Otra.} e5 2. Nf3 {Nueva.} *', 'white').repertoire!;
    const nuevas = newNotes(base, incoming);
    expect([...nuevas.keys()]).toEqual([after('e4', 'e5', 'Nf3')]);
    expect(newNotes(importPgn('1. e4 e5 *', 'white').repertoire!, importPgn('1. e4 e5 *', 'white').repertoire!).size).toBe(0);
  });

  it('detectColor y pgnChapters siguen funcionando con comentarios', () => {
    const pgn = '1. e4 {Hola [%cal Ge2e4]} e5 (1... c5) 2. Nf3 *';
    expect(importPgn(pgn, 'white').errors).toEqual([]);
  });
});

describe('notas del plan: exportar PGN', () => {
  const notes = (rep: Repertoire) => [...(rep.notes ?? [])].sort(([a], [b]) => a.localeCompare(b));

  it('ida y vuelta: exportar y reimportar da las mismas notas', () => {
    const pgn = '{Inicio.} 1. d4 {Peón de dama. [%cal Gc2c4]} Nf6 (1... d5 {[%csl Rd5]}) 2. c4 {Gambito.} e6 *';
    const rep = importPgn(pgn, 'white').repertoire!;
    const out = exportPgn(rep, 'Prueba');
    expect(out).toContain('[%cal');
    expect(out).toContain('[%csl');
    const again = importPgn(out, 'white').repertoire!;
    expect(notes(again)).toEqual(notes(rep));
    expect(notes(again).length).toBe(4);
  });

  it('la nota de una transposición se escribe una sola vez', () => {
    const rep = importPgn('1. d4 Nf6 (1... e6 2. c4 Nf6 3. g3) 2. c4 e6 {Única.} 3. Nc3 *', 'white').repertoire!;
    const out = exportPgn(rep, 'Prueba');
    expect(out.match(/Única\./g)).toHaveLength(1);
  });

  it('sin notas el PGN queda como antes (sin llaves de comentario)', () => {
    const rep = importPgn('1. d4 Nf6 (1... d5) 2. c4 *', 'white').repertoire!;
    const out = exportPgn(rep, 'Prueba');
    expect(out).not.toContain('{');
    expect(out).toContain('1. d4 Nf6 ( 1... d5 ) 2. c4 *');
  });

  it('una nota con una llave no rompe el PGN', () => {
    const rep = importPgn('1. e4 {Hola} e5 *', 'white').repertoire!;
    rep.notes!.set(after('e4'), { text: 'Ojo } con esto', shapes: [] });
    const again = importPgn(exportPgn(rep, 'Prueba'), 'white').repertoire!;
    expect(again.notes?.get(after('e4'))?.text).toBe('Ojo ) con esto');
    expect(again.moves.size).toBe(rep.moves.size);
  });
});

describe('notas del plan: guardar y cargar', () => {
  it('toNoteRows y fromRows son inversas, y sin notas no se añade el campo', () => {
    const rep = importPgn('1. e4 {Plan [%cal Gd2d4]} e5 *', 'white').repertoire!;
    const rows = toNoteRows('r1', rep.notes);
    expect(rows).toEqual([{ repertoire_id: 'r1', epd: after('e4'), comment: 'Plan', shapes: [{ orig: 'd2', dest: 'd4', brush: 'green' }] }]);
    const back = fromRows('white', START, [], rows.map(({ repertoire_id: _r, ...n }) => n));
    expect(back.notes).toEqual(rep.notes);
    expect(fromRows('white', START, []).notes).toBeUndefined();
    expect(toNoteRows('r1', undefined)).toEqual([]);
  });
});

describe('notas del plan: el estudio', () => {
  const rep = importPgn('1. e4 {Centro. [%cal Gd2d4] [%csl Ye4]} e5 2. Nf3 {Desarrolla.} *', 'white').repertoire!;

  it('enseña la nota de la pregunta y la de la posición a la que lleva la jugada, en ese orden', () => {
    rep.notes!.set(START, { text: 'Inicio.', shapes: [] });
    const n = planNotesOf(rep, START, after('e4'));
    expect(n.map((x) => x.note.text)).toEqual(['Inicio.', 'Centro.']);
    expect(planNotesOf(rep, after('e4', 'e5'), after('e4', 'e5', 'Nf3')).map((x) => x.note.text)).toEqual(['Desarrolla.']);
    expect(planNotesOf(rep, after('d4'))).toEqual([]);
  });

  it('dibuja las formas de la nota de la posición que se ve, sin pisar la flecha de la jugada', () => {
    const n = planNotesOf(rep, START, after('e4'));
    expect(shapesToDraw(n, after('e4'))).toEqual([{ orig: 'd2', dest: 'd4', brush: 'green' }, { orig: 'e4', brush: 'yellow' }]);
    expect(shapesToDraw(n, after('e4'), [{ orig: 'd2', dest: 'd4', brush: 'green' }])).toEqual([{ orig: 'e4', brush: 'yellow' }]);
    expect(shapesToDraw(n, after('d4'))).toEqual([]);
  });
});

describe('notas del plan: parar tras acertar', () => {
  const rep = importPgn('1. e4 {Centro.} e5 2. Nf3 {[%cal Gg1f3]} *', 'white').repertoire!;

  it('para solo con el ajuste activado y alguna nota con texto', () => {
    const conTexto = planNotesOf(rep, START, after('e4'));
    expect(pausesForNote(true, conTexto)).toBe(true);
    expect(pausesForNote(false, conTexto)).toBe(false);
  });

  it('sin notas, o con notas de solo formas o texto en blanco, no para', () => {
    expect(pausesForNote(true, [])).toBe(false);
    expect(pausesForNote(true, planNotesOf(rep, after('e4', 'e5'), after('e4', 'e5', 'Nf3')))).toBe(false);
    expect(pausesForNote(true, [{ epd: START, note: { text: '  ', shapes: [] } }])).toBe(false);
  });

  it('basta con la nota de la posición de la pregunta o con la de la jugada correcta', () => {
    expect(pausesForNote(true, planNotesOf(rep, after('e4'), after('e4', 'e5')))).toBe(true);
    expect(pausesForNote(true, planNotesOf(rep, START, after('d4')))).toBe(false);
  });
});

describe('notas del plan: migración', () => {
  it('crea la tabla con su clave, activa RLS y define las políticas de lectura y escritura', () => {
    expect(sql).toMatch(/create table if not exists public\.position_notes/);
    expect(sql).toMatch(/primary key \(repertoire_id, epd\)/);
    expect(sql).toMatch(/references public\.repertoires on delete cascade/);
    expect(sql).toMatch(/alter table public\.position_notes enable row level security/);
    expect(sql).toMatch(/create policy "leer notas si soy miembro" on public\.position_notes for select to authenticated\s+using \(public\.rep_role_of\(repertoire_id\) is not null\)/);
    expect(sql).toMatch(/create policy "escribir notas si edito" on public\.position_notes for all to authenticated\s+using \(public\.rep_role_of\(repertoire_id\) in \('owner', 'editor'\)\)\s+with check \(public\.rep_role_of\(repertoire_id\) in \('owner', 'editor'\)\)/);
    expect(sql).toMatch(/grant select, insert, update, delete on public\.position_notes to authenticated/);
  });

  it('se puede repetir (drop policy if exists antes de cada create policy) y solo añade', () => {
    expect(sql.match(/^drop policy if exists/gm)).toHaveLength(2);
    expect(sql).not.toMatch(/drop (table|column)|delete from|truncate/i);
    expect(sql).not.toContain('—');
  });
});

describe('notas del plan: edición desde el estudio', () => {
  it('se puede editar tras responder, al corregir, en la pausa del plan y al final, no al cargar ni a mitad de línea', () => {
    for (const ph of ['answer', 'fix', 'note', 'end']) expect(canEditNoteIn(ph)).toBe(true);
    for (const ph of ['loading', 'auto', 'done']) expect(canEditNoteIn(ph)).toBe(false);
  });
});
