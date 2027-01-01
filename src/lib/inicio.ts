// Primeros pasos del Inicio: qué está hecho y si la lista se enseña.
import type { Account } from './gamesStore';
import type { Progress, RepertoireSummary } from './store';

export interface DatosInicio {
  reps: RepertoireSummary[];
  progress: Map<string, Progress>;
  accounts: Account[];
  /** Partidas guardadas */
  games: number;
}

/**
 * Lo que se guarda en la cuenta ('tabiya-inicio'). Lleva el usuario porque la copia del
 * dispositivo sobrevive al cerrar sesión y no debe valer para otra cuenta.
 */
export interface EstadoInicio {
  u: string;
  cerrada: boolean;
  /** Ya ha pulsado "Mira tus errores" */
  errores: boolean;
}

/** Los 4 pasos, en orden: repertorio, practicar, Lichess y mirar los errores. */
export function pasosHechos(d: DatosInicio, errores: boolean): [boolean, boolean, boolean, boolean] {
  return [
    d.reps.length > 0,
    [...d.progress.values()].some((p) => !!p.studiedAt),
    d.games > 0 || d.accounts.some((a) => a.kind === 'lichess'),
    errores,
  ];
}

export function leerEstado(raw: string | null, uid: string): EstadoInicio | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<EstadoInicio>;
    return v.u === uid ? { u: uid, cerrada: !!v.cerrada, errores: !!v.errores } : null;
  } catch {
    return null;
  }
}

/** La primera vez: quien ya tiene repertorio, ha practicado y ha conectado Lichess no ve la lista. */
export function estadoInicial(d: DatosInicio, uid: string): EstadoInicio {
  const [a, b, c] = pasosHechos(d, false);
  return { u: uid, cerrada: a && b && c, errores: false };
}
