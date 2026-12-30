import { useEffect, useState } from 'react';
import { onSettingsPulled, readSetting, saveSetting } from './settingsSync';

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
  /** Tras acertar, parar y enseñar la nota del plan (si la posición tiene nota con texto); además activa las notas y sus formas */
  stopOnNote: boolean;
  /** Tus partidas reales cuentan como repaso de las jugadas de tu libro (encendido por defecto) */
  gamesCountAsReview: boolean;
  /** Ritmos de partida que cuentan en aciertos, fallos y repasos. Se aplica al contar (en el servidor), no al procesar. */
  countedSpeeds: string[];
  /** Tras responder al estudiar, una línea con cuántas veces has llegado a la jugada y tu % de aciertos */
  showAnswerCount: boolean;
  /** Límite propio de cada repertorio (por su id). El que no está usa el general (limit, maxDepth, minSharePct). */
  byRep: Record<string, RepLimit>;
}

/** Hasta dónde se estudia. */
export type RepLimit = Pick<StudySettings, 'limit' | 'maxDepth' | 'minSharePct'>;

/** El límite que vale para un repertorio: el suyo, o el general si no tiene. */
export function limitFor(s: StudySettings, repertoireId: string): RepLimit {
  return s.byRep[repertoireId] ?? { limit: s.limit, maxDepth: s.maxDepth, minSharePct: s.minSharePct };
}

/** Los límites propios con el de un repertorio puesto, o quitado (null: vuelve a usar el general). */
export function withRepLimit(s: StudySettings, repertoireId: string, own: RepLimit | null): StudySettings['byRep'] {
  const byRep = { ...s.byRep };
  if (own) byRep[repertoireId] = own;
  else delete byRep[repertoireId];
  return byRep;
}

/** Ritmos que cuentan por defecto: todos menos bullet (con prisa, salirse del libro no dice nada). */
export const DEFAULT_COUNTED_SPEEDS = ['blitz', 'rapid', 'classical', 'correspondence'];

const DEFAULTS: StudySettings = { limit: 'end', maxDepth: 12, minSharePct: 1, pauseAtEnd: true, order: 'frequent', stopOnNote: true, gamesCountAsReview: true, countedSpeeds: DEFAULT_COUNTED_SPEEDS, showAnswerCount: true, byRep: {} };
/** Opciones de frecuencia mínima, en %. */
export const MIN_SHARE_OPTIONS = [0.5, 1, 2, 5, 10];

function read(): StudySettings {
  try {
    const saved = JSON.parse(readSetting('tabiya-ajustes-estudio') ?? '{}') as Partial<StudySettings>;
    const s = { ...DEFAULTS, ...saved };
    // Guardado antes de elegir el tipo de límite: una profundidad puesta (o un mínimo) lo decide.
    if (!saved.limit) s.limit = saved.maxDepth ? 'depth' : saved.minSharePct ? 'freq' : 'end';
    if (!s.maxDepth) s.maxDepth = DEFAULTS.maxDepth;
    if (!MIN_SHARE_OPTIONS.includes(s.minSharePct)) s.minSharePct = DEFAULTS.minSharePct;
    if (!s.byRep || typeof s.byRep !== 'object') s.byRep = {};
    return s;
  } catch {
    return DEFAULTS;
  }
}

/** Lectura suelta del ajuste, para fuera de los componentes. */
export const readGamesCountAsReview = () => read().gamesCountAsReview === true;

/** Ajustes del estudio, guardados en la cuenta (y en el dispositivo, para usarlos sin conexión). */
export function useStudySettings() {
  const [settings, setSettings] = useState<StudySettings>(read);
  useEffect(() => onSettingsPulled(() => setSettings(read())), []);
  const update = (patch: Partial<StudySettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveSetting('tabiya-ajustes-estudio', JSON.stringify(next));
  };
  return [settings, update] as const;
}
