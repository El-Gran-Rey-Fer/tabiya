import { useState } from 'react';

export interface StudySettings {
  /** Profundidad máxima en jugadas completas */
  maxDepth: number;
  /** Esperar a "Siguiente" al acabar cada línea */
  pauseAtEnd: boolean;
}

const KEY = 'tabiya-ajustes-estudio';
const DEFAULTS: StudySettings = { maxDepth: 8, pauseAtEnd: true };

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
