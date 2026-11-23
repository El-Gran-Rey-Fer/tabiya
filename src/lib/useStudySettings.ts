import { useState } from 'react';

export interface StudySettings {
  /** Profundidad máxima en jugadas completas */
  maxDepth: number;
  /** Esperar a "Siguiente" al acabar cada línea */
  pauseAtEnd: boolean;
  /** Lo nuevo: en el orden del libro, o primero las líneas a las que más se llega (datos de Lichess) */
  order: 'book' | 'frequent';
  /** Solo posiciones a las que se llega en al menos este % de las partidas (0 = todas) */
  minSharePct: number;
}

const KEY = 'tabiya-ajustes-estudio';
const DEFAULTS: StudySettings = { maxDepth: 0, pauseAtEnd: true, order: 'frequent', minSharePct: 0 };
/** Opciones de frecuencia mínima, en %. */
export const MIN_SHARE_OPTIONS = [0, 0.5, 1, 2, 5];

function read(): StudySettings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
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
