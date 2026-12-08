// Notas del plan en el estudio: qué se enseña tras responder.
// Antes de responder no se enseña nada (no chivar); después, la nota de la
// posición de la pregunta y la de la posición a la que lleva la jugada correcta.

import type { PositionNote, Repertoire } from './repertoire';

export interface PlanNote {
  epd: string;
  note: PositionNote;
}

/** Notas con algo que enseñar: la de la posición de la pregunta y, después, la de la que sigue a la jugada correcta. */
export function planNotesOf(rep: Repertoire, from: string, to?: string): PlanNote[] {
  const out: PlanNote[] = [];
  for (const epd of to && to !== from ? [from, to] : [from]) {
    const note = rep.notes?.get(epd);
    if (note && (note.text || note.shapes.length > 0)) out.push({ epd, note });
  }
  return out;
}

export interface BoardShape {
  orig: string;
  dest?: string;
  brush: 'green' | 'red' | 'blue' | 'yellow';
}

/**
 * Formas de las notas que se dibujan sobre el tablero que se está viendo (las de
 * la posición mostrada). Si ya hay una flecha igual (la de la jugada que toca),
 * esa manda y la de la nota no se repite encima.
 */
export function shapesToDraw(notes: PlanNote[], shownEpd: string, existing: BoardShape[] = []): BoardShape[] {
  const taken = new Set(existing.map((s) => `${s.orig}${s.dest ?? ''}`));
  const out: BoardShape[] = [];
  for (const { epd, note } of notes) {
    if (epd !== shownEpd) continue;
    for (const s of note.shapes) {
      const key = `${s.orig}${s.dest ?? ''}`;
      if (taken.has(key)) continue;
      taken.add(key);
      out.push(s);
    }
  }
  return out;
}

/**
 * ¿Se para tras acertar para que se lea el plan? Solo con el ajuste activado y si alguna
 * de las notas (la de la pregunta o la de la jugada correcta) tiene texto: una nota con
 * solo formas no para. Con el ajuste desactivado tampoco se enseñan notas ni formas.
 */
export function pausesForNote(enabled: boolean, notes: PlanNote[]): boolean {
  return enabled && notes.some((n) => n.note.text.trim() !== '');
}

/** Fases del estudio en las que se puede crear o editar la nota de la posición que se ve. */
export function canEditNoteIn(phase: string): boolean {
  return phase === 'answer' || phase === 'fix' || phase === 'note' || phase === 'end';
}
