// A qué repertorio abrir cuando una partida o una estadística habla de una posición. Como las
// estadísticas se calculan sobre el libro unido de cada color, la posición puede estar en varios
// repertorios: si hay uno solo se abre directamente; si hay varios, se elige; si no hay ninguno
// (o no se pudo saber), se usa la pista que traiga la fila, si existe.

export interface RepChoice { id: string; name: string }

export type OpenDecision =
  | { kind: 'open'; id: string }
  | { kind: 'pick'; list: RepChoice[] }
  | { kind: 'none' };

/** Qué hacer con los repertorios candidatos (ya sin repetir) y la pista de la fila. */
export function decideOpen(candidates: RepChoice[], hint?: string | null): OpenDecision {
  if (candidates.length === 1) return { kind: 'open', id: candidates[0].id };
  if (candidates.length > 1) return { kind: 'pick', list: candidates };
  return hint ? { kind: 'open', id: hint } : { kind: 'none' };
}
