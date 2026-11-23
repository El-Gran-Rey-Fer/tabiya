import { useState } from 'react';

/** Hasta dónde se estudia cada línea: hasta el final, hasta una jugada, o mientras sea frecuente en Lichess. */
export type StudyLimit = 'end' | 'depth' | 'freq';

export interface StudySettings {
  limit: StudyLimit;
  /** Con límite por jugadas: hasta qué jugada (en una rama, cuántas desde su inicio) */
  maxDepth: number;
  /** Con límite por frecuencia: % mínimo de las partidas de Lichess que llegan al repertorio */
  minSharePct: number;
  /** Esperar a "Siguiente" al acabar cada línea */
  pauseAtEnd: boolean;
  /** Lo nuevo: en el orden del libro, o primero las líneas a las que más se llega (datos de Lichess) */
  order: 'book' | 'frequent';
}

const KEY = 'tabiya-ajustes-estudio';
const DEFAULTS: StudySettings = { limit: 'end', maxDepth: 12, minSharePct: 1, pauseAtEnd: true, order: 'frequent' };
/** Opciones de frecuencia mínima, en %. */
export const MIN_SHARE_OPTIONS = [0.5, 1, 2, 5, 10];

function read(): StudySettings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<StudySettings>;
    const s = { ...DEFAULTS, ...saved };
    // Guardado antes de elegir el tipo de límite: una profundidad puesta (o un mínimo) lo decide.
    if (!saved.limit) s.limit = saved.maxDepth ? 'depth' : saved.minSharePct ? 'freq' : 'end';
    if (!s.maxDepth) s.maxDepth = DEFAULTS.maxDepth;
    if (!MIN_SHARE_OPTIONS.includes(s.minSharePct)) s.minSharePct = DEFAULTS.minSharePct;
    return s;
  } catch {
    return DEFAULTS;
  }
}

/** Ajustes del estudio, guardados en este navegador (más adelante irán a la cuenta). */
export function useStudySettings() {
  const [settings, setSettings] = useState<StudySettings>(read);
  const update = (patch: Partial<StudySettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* sin almacenamiento: solo en memoria */ }
  };
  return [settings, update] as const;
}
