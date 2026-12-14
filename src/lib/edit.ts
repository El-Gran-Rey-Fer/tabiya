// Cambios de un repertorio ya cargado, aplicados en memoria tras guardarlos en el servidor.
// Así la pantalla se actualiza al momento y no hay que volver a descargar el repertorio entero.

import { isEmptyNote } from './noteEdit';
import type { PositionNote, RepMove, Repertoire } from './repertoire';

const byPriority = (a: RepMove, b: RepMove) => (b.priority ?? 0) - (a.priority ?? 0);
const fen = (epd: string) => `${epd} 0 1`;
const same = (a: RepMove, b: RepMove) => a.from === b.from && a.to === b.to;

function copy(rep: Repertoire): Repertoire {
  return { ...rep, positions: new Map(rep.positions), moves: new Map(rep.moves), notes: rep.notes ? new Map(rep.notes) : undefined };
}

/** Jugadas nuevas (con su prioridad ya decidida). Si ya existía una igual, no se toca. */
export function withAdded(rep: Repertoire, moves: RepMove[]): Repertoire {
  const out = copy(rep);
  for (const m of moves) {
    const list = [...(out.moves.get(m.from) ?? [])];
    if (list.some((x) => x.to === m.to)) continue;
    list.push(m);
    list.sort(byPriority);
    out.moves.set(m.from, list);
    if (!out.positions.has(m.from)) out.positions.set(m.from, fen(m.from));
    if (!out.positions.has(m.to)) out.positions.set(m.to, fen(m.to));
  }
  return out;
}

/** Quita jugadas (lo que devuelve pruneFrom al borrar). */
export function withoutMoves(rep: Repertoire, gone: RepMove[]): Repertoire {
  const out = copy(rep);
  for (const m of gone) {
    const list = (out.moves.get(m.from) ?? []).filter((x) => !same(x, m));
    if (list.length) out.moves.set(m.from, list);
    else out.moves.delete(m.from);
  }
  return out;
}

/** Cambia la prioridad de jugadas que ya existen (promover, ordenar por frecuencia). */
export function withPriorities(rep: Repertoire, changed: RepMove[]): Repertoire {
  const out = copy(rep);
  for (const c of changed) {
    const list = out.moves.get(c.from);
    if (!list) continue;
    out.moves.set(c.from, list.map((x) => (same(x, c) ? { ...x, priority: c.priority } : x)).sort(byPriority));
  }
  return out;
}

/** ⭐ importante o sin estudiar en una jugada. */
export function withMark(rep: Repertoire, move: RepMove, mark: { important?: boolean; noStudy?: boolean }): Repertoire {
  const out = copy(rep);
  const list = out.moves.get(move.from);
  if (!list) return out;
  out.moves.set(move.from, list.map((x) => (same(x, move) ? { ...x, ...mark } : x)));
  return out;
}

/** Nota de una posición; una nota vacía la quita. */
export function withNote(rep: Repertoire, epd: string, note: PositionNote): Repertoire {
  const out = copy(rep);
  const notes = new Map(out.notes ?? []);
  if (isEmptyNote(note)) notes.delete(epd);
  else notes.set(epd, { text: note.text.trim(), shapes: note.shapes });
  out.notes = notes.size ? notes : undefined;
  return out;
}

/** Nombre de rama de una posición; un nombre vacío (tras recortar) lo quita. */
export function withBranchName(rep: Repertoire, epd: string, name: string): Repertoire {
  const out = copy(rep);
  const names = new Map(out.names ?? []);
  const clean = name.trim();
  if (!clean) names.delete(epd);
  else names.set(epd, clean);
  out.names = names.size ? names : undefined;
  return out;
}
