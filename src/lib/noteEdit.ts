import type { NoteShape, PositionNote } from './repertoire';

export type Brush = NoteShape['brush'];

/** Estado de la edición por toques: formas dibujadas y la primera casilla tocada, si la hay. */
export interface TapState {
  shapes: NoteShape[];
  first?: string;
}

/**
 * Un toque en una casilla. El primero se recuerda; el segundo cierra la forma:
 * la misma casilla = círculo, otra = flecha. Si la forma ya existe con el mismo
 * color se quita; con otro color, se cambia el color.
 */
export function tapSquare(state: TapState, sq: string, brush: Brush): TapState {
  if (state.first === undefined) return { shapes: state.shapes, first: sq };
  const orig = state.first;
  const dest = sq === orig ? undefined : sq;
  const same = (s: NoteShape) => s.orig === orig && s.dest === dest;
  const found = state.shapes.find(same);
  let shapes: NoteShape[];
  if (!found) shapes = [...state.shapes, dest ? { orig, dest, brush } : { orig, brush }];
  else if (found.brush === brush) shapes = state.shapes.filter((s) => !same(s));
  else shapes = state.shapes.map((s) => (same(s) ? { ...s, brush } : s));
  return { shapes };
}

/** Una nota sin texto (en blanco) ni formas no se guarda: se borra. */
export function isEmptyNote(note: PositionNote): boolean {
  return note.text.trim() === '' && note.shapes.length === 0;
}
