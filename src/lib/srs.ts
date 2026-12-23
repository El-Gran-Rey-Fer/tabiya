// Repetición espaciada con FSRS (el algoritmo de Anki).
// Los parámetros se ajustan aquí, por detrás; el usuario no los ve.
// Solo hay dos respuestas: acierto (Good) o fallo (Again). La dificultad de cada
// posición la lleva FSRS: si fallas a menudo, los plazos crecen más despacio.

import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card } from 'ts-fsrs';

export const SRS_PARAMS = generatorParameters({
  // Probabilidad buscada de acordarse el día del repaso. Con 0.97, acertando
  // siempre: 1, 2, 4, 7, 13, 22, 36, 58, 90 días... y más de un año hacia el
  // acierto 13. Con 0.9 los plazos se disparaban (3 años al sexto acierto).
  request_retention: 0.97,
  maximum_interval: 1095, // como mucho, 3 años sin ver una posición
  enable_fuzz: true, // reparte un poco las fechas para que no se amontonen
  learning_steps: ['10m'], // primer intento fallado: vuelve a los 10 minutos
  relearning_steps: ['5m'], // tras un fallo: vuelve a los 5 minutos, en la misma sesión
});

const scheduler = fsrs(SRS_PARAMS);

/**
 * Una posición está aprendida cuando su próximo repaso está a estos días o más:
 * con los plazos de arriba (1, 2, 4, 7 días... acertando siempre), al tercer
 * acierto seguido en días distintos. Antes eran 5 días y, antes aún, 7 (cuatro
 * aciertos, más de una semana: todo parecía sin aprender). Mientras no
 * lo esté, la juegas tú aunque vayas camino de otra; si la fallas, deja de estarlo.
 * Misma regla en rep_progress y study_summary (supabase/migrations).
 */
export const LEARNED_DAYS = 4;

/** Las primeras veces una posición se juega siempre a mano, hasta llevar estos aciertos. */
export const MANUAL_FIRST_SUCCESSES = 3;

/**
 * Después, una posición no aprendida se pide a mano como mucho una vez cada tantas horas:
 * si la acertaste hace poco, en las siguientes líneas se juega sola. Repetirla
 * muchas veces el mismo día apenas ayuda a recordarla más tiempo.
 */
export const REINFORCE_GAP_HOURS = 12;

/** Acertada hace menos de REINFORCE_GAP_HOURS (y la última vez fue acierto). */
export const recentlyCorrect = (c: CardRow | undefined, now: Date) =>
  !!c?.fsrs?.last_review && c.streak > 0 &&
  now.getTime() - new Date(c.fsrs.last_review).getTime() < REINFORCE_GAP_HOURS * 3600e3;

export const isLearned = (c: CardRow | undefined) =>
  !!c?.fsrs && c.fsrs.state === State.Review && c.fsrs.scheduled_days >= LEARNED_DAYS;

/**
 * Tras ver una jugada nueva con la flecha, vuelve a los 10 minutos para
 * probarla sin flecha (preguntar lo que acabas de ver no prueba nada). Como
 * se guarda que la has visto, vale aunque cierres y sigas en otro dispositivo.
 */
export const PREVIEW_MINUTES = 10;

/** Clave de una tarjeta: posición y jugada. */
export const cardKey = (epd: string, to: string) => `${epd}|${to}`;

/**
 * Estado de una tarjeta tal y como se guarda en la base de datos. Una tarjeta
 * es una jugada tuya: la posición desde la que juegas (epd) y la posición a la
 * que lleva (to). Es común a todos tus repertorios que tienen esa jugada.
 */
export interface CardRow {
  epd: string;
  to: string;
  /** null = el algoritmo aún no la ha puntuado (nunca vista, o solo vista con la flecha) */
  fsrs: Card | null;
  due: string | null;
  successes: number;
  failures: number;
  streak: number;
  /** Cuándo la viste con la flecha estudiando (ISO). Ver no la da por aprendida, pero ya no es nueva. */
  seen?: string | null;
}

/**
 * Toca enseñarla con la flecha: nunca vista, o nunca acertada. Una posición
 * que solo tiene fallos (por ejemplo, porque te saliste ahí en una partida)
 * aún no te la sabes: preguntártela sin flecha no tiene sentido.
 */
export const isNew = (c: CardRow | undefined) =>
  !c || (!c.fsrs && !c.due) || ((c.fsrs?.state === State.New || (!!c.fsrs && !c.successes)) && !seenSinceGraded(c));

/**
 * La viste con la flecha después de su último intento (o sin ninguno): toca
 * probarla sin flecha. Si después la fallas, vuelve a salir con flecha.
 */
export const seenSinceGraded = (c: CardRow) =>
  !!c.seen && (!c.fsrs?.last_review || new Date(c.seen).getTime() >= new Date(c.fsrs.last_review).getTime());

/** Cuándo toca: la vista con la flecha, en su plazo; si no, lo que diga el algoritmo. */
export const dueOf = (c: CardRow) => new Date(c.fsrs && !seenSinceGraded(c) ? c.fsrs.due : c.due!);

/** Toca repasarla ya (incluida una vista con la flecha cuyo plazo ha pasado). */
export const isDue = (c: CardRow | undefined, now: Date) =>
  !!c && !isNew(c) && dueOf(c) <= now;

/**
 * Vista con la flecha estudiando: no se puntúa (no cuenta como acierto), pero
 * se guarda que la has visto y se programa la prueba sin flecha. Lo anterior
 * (fallos, historial del algoritmo) se conserva.
 */
export function previewed(epd: string, now: Date, prev?: CardRow, to = prev?.to ?? ''): CardRow {
  return {
    epd, to, fsrs: prev?.fsrs ?? null,
    due: new Date(now.getTime() + PREVIEW_MINUTES * 60e3).toISOString(),
    successes: prev?.successes ?? 0, failures: prev?.failures ?? 0, streak: 0,
    seen: now.toISOString(),
  };
}

/** Las fechas llegan de la base de datos como texto. */
function revive(card: Card): Card {
  return { ...card, due: new Date(card.due), last_review: card.last_review ? new Date(card.last_review) : undefined };
}

/**
 * Una jugada acertada en una partida cuando la tarjeta nunca se ha estudiado: queda ya aprendida
 * (estado Review y plazo de LEARNED_DAYS), con la fecha de la partida. Conserva lo que hubiera (vista con la flecha).
 */
export function learnedFromGame(prev: CardRow | undefined, epd: string, to: string, at: Date, now: Date = at): CardRow {
  // El plazo se cuenta desde hoy (no desde la fecha de la partida): una partida antigua no deja el repaso vencido.
  const due = new Date(Math.max(at.getTime(), now.getTime()) + LEARNED_DAYS * 86400e3);
  const base = createEmptyCard(at);
  const fsrs: Card = {
    ...base, due, stability: 6, difficulty: 5, elapsed_days: 0, scheduled_days: LEARNED_DAYS,
    reps: 1, lapses: 0, state: State.Review, last_review: at,
  };
  return { epd, to, fsrs, due: due.toISOString(), successes: 1, failures: prev?.failures ?? 0, streak: 1, seen: prev?.seen ?? null };
}

/** Resultado de responder una posición: la tarjeta nueva y lo que se guarda en el historial. */
export function grade(prev: CardRow | undefined, epd: string, correct: boolean, now: Date, to = prev?.to ?? ''): CardRow {
  const card = prev?.fsrs ? revive(prev.fsrs) : createEmptyCard(now);
  const next = scheduler.next(card, now, correct ? Rating.Good : Rating.Again).card;
  return {
    epd,
    to,
    fsrs: next,
    due: next.due.toISOString(),
    successes: (prev?.successes ?? 0) + (correct ? 1 : 0),
    failures: (prev?.failures ?? 0) + (correct ? 0 : 1),
    streak: correct ? (prev?.streak ?? 0) + 1 : 0,
    seen: prev?.seen ?? null,
  };
}

/**
 * Con varias jugadas tuyas válidas en una posición vale cualquiera: al acertar una, las demás se
 * aplazan hasta `until` (el plazo de la acertada). Solo cambia la fecha: ni aciertos ni racha.
 * undefined = no hay nada que aplazar (nueva, o ya toca más tarde).
 */
export function postponed(c: CardRow | undefined, until: string): CardRow | undefined {
  if (!c || isNew(c) || dueOf(c) >= new Date(until)) return undefined;
  return { ...c, due: until, fsrs: c.fsrs && { ...c.fsrs, due: new Date(until) } };
}

const DAY_MS = 86400e3;

/**
 * Acierto en una partida de una tarjeta ya estudiada: igual que un acierto en estudio
 * (el plazo crece con los aciertos acumulados), pero el plazo se cuenta desde hoy, no
 * desde la fecha de la partida, y nunca queda antes de lo que ya tenía.
 */
export function gameHit(prev: CardRow | undefined, epd: string, to: string, at: Date, now: Date): CardRow {
  const studied = !!prev?.fsrs && !isNew(prev);
  if (!studied) return learnedFromGame(prev, epd, to, at, now);
  const card = grade(prev, epd, true, at, to);
  const due = new Date(Math.max(card.fsrs!.due.getTime(), now.getTime() + card.fsrs!.scheduled_days * DAY_MS));
  return { ...card, due: due.toISOString(), fsrs: { ...card.fsrs!, due } };
}

/**
 * Fallo (o salida) en una partida de una tarjeta ya estudiada: igual que un fallo en estudio
 * (resta estabilidad, suma fallo, racha a cero) y vuelve a tocar ya, no en la fecha de la partida.
 */
export function gameFail(prev: CardRow, epd: string, to: string, at: Date, now: Date): CardRow {
  const card = grade(prev, epd, false, at, to);
  const due = new Date(Math.min(card.fsrs!.due.getTime(), now.getTime()));
  return { ...card, due: due.toISOString(), fsrs: { ...card.fsrs!, due } };
}

/** Un día de historial de una jugada: [momento (ISO), hubo algún fallo, la última respuesta fue acierto]. */
export type HistoryDay = [at: string, failed: boolean, endsOk: boolean];

// Sin reparto al azar: repetir el recálculo da siempre lo mismo y el plazo no se va estirando solo.
const replayScheduler = fsrs({ ...SRS_PARAMS, enable_fuzz: false });

/**
 * El plazo que le corresponde a una tarjeta si se cuenta todo su historial (estudio y partidas, por orden),
 * incluidas las partidas anteriores a su último repaso, que en su momento no la movieron. Solo alarga:
 * devuelve null si no hay nada que alargar (o si la tarjeta no viene de acertar). El último repaso, los
 * contadores y la racha no cambian.
 */
export function extendFromHistory(card: CardRow, days: HistoryDay[]): CardRow | null {
  if (!card.fsrs?.last_review || card.fsrs.state !== State.Review || card.streak < 1 || !days.at(-1)?.[2]) return null;
  let replay = createEmptyCard(new Date(days[0][0]));
  for (const [at, failed, endsOk] of days) {
    const when = new Date(at);
    if (failed) replay = replayScheduler.next(replay, when, Rating.Again).card;
    if (endsOk) replay = replayScheduler.next(replay, when, Rating.Good).card;
  }
  if (replay.state !== State.Review) return null;
  const due = new Date(new Date(card.fsrs.last_review).getTime() + replay.scheduled_days * DAY_MS);
  if (due <= new Date(card.fsrs.due)) return null;
  const next: Card = { ...card.fsrs, due, stability: Math.max(card.fsrs.stability, replay.stability), scheduled_days: replay.scheduled_days };
  return { ...card, fsrs: next, due: due.toISOString() };
}
