// Estadísticas: qué enseña cada sección en cada momento. La pantalla tiene dos pestañas (Partidas y
// Estudio); en cada una las secciones existen siempre, en este orden y con su título desde el primer
// pintado: mientras llega su dato va un esqueleto de alto parecido al del contenido, para que la
// pantalla no salte cuando llegan las peticiones (cada una tarda lo que tarda). Aquí vive solo la
// lógica; el pintado está en Stats.tsx.

import { TOP } from './gamesStore';
export { EXIT_BATCH_MIN, EXIT_BATCH_START, isStatementTimeout, reduceExitBatch } from './exitBatch';

export type Tab = 'partidas' | 'estudio';
export type SectionId =
  | 'comoTeVa' | 'evolucion' | 'tarjetas' | 'importantes' | 'todas' | 'porApertura'
  | 'progreso' | 'repasos' | 'dificiles';

/** Orden fijo de cada pestaña. */
export const TAB_SECTIONS: Record<Tab, SectionId[]> = {
  partidas: ['comoTeVa', 'evolucion', 'tarjetas', 'importantes', 'todas', 'porApertura'],
  estudio: ['progreso', 'repasos', 'dificiles'],
};

/** skeleton: esqueleto con su título; content: el contenido (que puede ocultarse si está vacío); none: nada. */
export type SectionState = 'skeleton' | 'content' | 'none';

export interface PlanInput {
  tab: Tab;
  /** Ya ha llegado stats_summary y, si es así, cuántas partidas hay */
  games: number | null;
  /** Evolución, aperturas con nombre (y los árboles que hacen falta) y estudio: ya están listos */
  prog: boolean; openings: boolean; study: boolean;
  /** Ya se conoce la lista de repertorios (las tarjetas ocupan su sitio desde ahí, con sus cifras vacías hasta que lleguen) */
  reps?: boolean;
  /** Sin tarjetas: dentro de un repertorio, o sin ningún repertorio */
  noCards?: boolean;
  /** Peticiones que han fallado (el error se enseña arriba: sin esqueletos girando) */
  failed: { resumen?: boolean; evolucion?: boolean; estudio?: boolean };
}

/** Qué enseña cada sección de la pestaña activa, en el orden de la pantalla. */
export function statsPlan(i: PlanInput): { id: SectionId; state: SectionState }[] {
  const loaded = i.games !== null;
  // Lo que cuelga de las partidas: sin ellas (o con error) no se enseña nada; sin respuesta aún, esqueleto.
  const gated = (ready: boolean): SectionState =>
    loaded ? (i.games! > 0 ? (ready ? 'content' : 'skeleton') : 'none') : i.failed.resumen ? 'none' : 'skeleton';
  const own = (ready: boolean, failed?: boolean): SectionState => (ready ? 'content' : failed ? 'none' : 'skeleton');
  const state: Record<SectionId, SectionState> = {
    comoTeVa: gated(loaded),
    // La evolución es otra petición; con su error se queda el título y los botones, sin esqueleto.
    evolucion: gated(i.prog || !!i.failed.evolucion),
    tarjetas: i.noCards ? 'none' : gated(!!i.reps),
    // Las importantes necesitan los nombres de las aperturas; "todas las salidas" es un bloque plegado: sus tablas llevan su propio esqueleto.
    importantes: gated(i.openings),
    todas: gated(loaded),
    porApertura: gated(i.openings),
    progreso: own(i.study, i.failed.estudio),
    repasos: own(i.study, i.failed.estudio),
    dificiles: own(i.study, i.failed.estudio),
  };
  return TAB_SECTIONS[i.tab].map((id) => ({ id, state: state[id] }));
}

// --- Alto reservado -----------------------------------------------------------------------------
/** Una fila de una tabla con tablero: MiniBoard de 64 px más el relleno de `td.board-cell`, y su línea. */
export const BOARD_ROW_PX = 76;
const THEAD_PX = 30;
const boardTable = THEAD_PX + TOP * BOARD_ROW_PX;
/** Una tarjeta de "Lo importante" o de "Lo que más fallas", con su separación */
export const CARD_PX = 96;
/** Una tarjeta de repertorio con su borde (202 px: ver .rep-card en index.css). Las de cada color van en una fila con deslizamiento lateral */
export const CARD_ROW_PX = 202;

export interface SkeletonHeight { wide: number; narrow: number }
const same = (n: number): SkeletonHeight => ({ wide: n, narrow: n });

/**
 * Alto mínimo del esqueleto de cada bloque (px). `narrow` es el del móvil (menos de 640 px), donde las
 * tarjetas y los gráficos se apilan. Son aproximaciones: lo importante es no empezar de cero.
 */
export const SKELETON_PX = {
  /** Tres cifras en tarjetas (la etiqueta reserva dos líneas) */
  cards: same(88),
  /** Un gráfico a ancho completo (hasta 560 px; en móvil, el SVG es más bajo) con su selector y su leyenda */
  evolucion: { wide: 430, narrow: 300 },
  /** Dos secciones (Blancas y Negras) con su fila de tarjetas */
  tarjetas: { wide: 2 * (36 + CARD_ROW_PX), narrow: 2 * (36 + CARD_ROW_PX) },
  /** Hasta 5 tarjetas (o ninguna): se reserva un término medio, unas dos, para que el error al llegar sea pequeño en cualquier caso */
  importantes: { wide: CARD_PX + 8, narrow: 2 * CARD_PX + 8 },
  /** Lista de 10 filas con tablero (todas las salidas, lo que no cubres) */
  boardTable: same(boardTable),
  /** Por apertura: hasta 11 barras; se reservan unas 6 */
  openings: { wide: 6 * 38, narrow: 6 * 52 },
  /** Lo que más fallas: 5 tarjetas */
  dificiles: { wide: 3 * CARD_PX, narrow: 5 * CARD_PX },
} satisfies Record<string, SkeletonHeight>;
export type SkeletonKind = keyof typeof SKELETON_PX;

/**
 * ¿Hay que recalcular las salidas guardadas del libro? Solo si el servidor las da por desfasadas y todavía no
 * se ha intentado en esta tanda (montaje o cambio de `fill.reloads`): así, si siguen desfasadas tras refrescar,
 * no entra en bucle y se enseña lo que haya.
 */
export function shouldRefreshExits(stale: boolean | undefined, attemptedFor: number | null, batch: number): boolean {
  return stale === true && attemptedFor !== batch;
}

/** Vueltas máximas del refresco por tandas: tope de seguridad para no entrar en bucle. */
export const MAX_EXIT_ROUNDS = 200;


/**
 * ¿Hay que pedir otra tanda de salidas del libro? Sí si el servidor dice que quedan partidas, o que el libro
 * cambió durante la tanda (hay que volver a empezar), y no se ha llegado al tope de vueltas.
 * `round` es el número de tandas ya hechas (la que acaba de volver incluida).
 */
export function shouldContinueExits(batch: { remaining: number; restart: boolean }, round: number, max = MAX_EXIT_ROUNDS): boolean {
  return round < max && (batch.remaining > 0 || batch.restart);
}
