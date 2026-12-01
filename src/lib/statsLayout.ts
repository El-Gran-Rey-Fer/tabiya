// Estadísticas: qué enseña cada sección en cada momento. Las secciones existen siempre, en este
// orden y con su título desde el primer pintado: mientras llega su dato va un esqueleto de alto
// parecido al del contenido, para que la pantalla no salte cuando llegan las peticiones (cada una
// tarda lo que tarda). Aquí vive solo la lógica; el pintado está en Stats.tsx.

import { TOP } from './gamesStore';

export type SectionId =
  | 'comoTeVa' | 'evolucion' | 'dondeSales' | 'faltaLibro' | 'acabaPrep' | 'noCubres' | 'porApertura' | 'cuestan' | 'estudio';

/** Orden fijo de la pantalla. */
export const SECTION_ORDER: SectionId[] = [
  'comoTeVa', 'evolucion', 'dondeSales', 'faltaLibro', 'acabaPrep', 'noCubres', 'porApertura', 'cuestan', 'estudio',
];

/** skeleton: esqueleto con su título; content: el contenido (que puede ocultarse si está vacío); none: nada. */
export type SectionState = 'skeleton' | 'content' | 'none';

export interface PlanInput {
  /** Ya ha llegado stats_summary y, si es así, cuántas partidas hay */
  games: number | null;
  /** Evolución, lo que no cubres, aperturas con nombre y estudio: ya están listos */
  prog: boolean; uncovered: boolean; openings: boolean; study: boolean;
  /** Peticiones que han fallado (el error se enseña arriba: sin esqueletos girando) */
  failed: { resumen?: boolean; evolucion?: boolean; nocubres?: boolean; estudio?: boolean };
}

/** Qué enseña cada sección, en el orden de la pantalla. */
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
    dondeSales: gated(loaded),
    faltaLibro: gated(loaded),
    acabaPrep: gated(loaded),
    noCubres: i.failed.nocubres && !i.uncovered ? 'none' : gated(i.uncovered),
    porApertura: gated(i.openings),
    cuestan: own(i.study, i.failed.estudio),
    estudio: own(i.study, i.failed.estudio),
  };
  return SECTION_ORDER.map((id) => ({ id, state: state[id] }));
}

// --- Alto reservado -----------------------------------------------------------------------------
/** Una fila de una tabla con tablero: MiniBoard de 64 px más el relleno de `td.board-cell`, y su línea. */
export const BOARD_ROW_PX = 76;
const THEAD_PX = 30;
const boardTable = THEAD_PX + TOP * BOARD_ROW_PX;

export interface SkeletonHeight { wide: number; narrow: number }
const same = (n: number): SkeletonHeight => ({ wide: n, narrow: n });

/**
 * Alto mínimo del esqueleto de cada bloque (px). `narrow` es el del móvil (menos de 640 px), donde las
 * tarjetas y los gráficos se apilan. Son aproximaciones: lo importante es no empezar de cero.
 */
export const SKELETON_PX = {
  /** Tarjetas y tabla por color y ritmo */
  cards: { wide: 330, narrow: 470 },
  /** Tres gráficos */
  evolucion: { wide: 240, narrow: 700 },
  /** Lista de 10 filas con tablero (dónde te sales, lo que no cubres, lo que más te cuesta) */
  boardTable: same(boardTable),
  /** Por apertura: unas 10 filas de texto */
  openings: same(THEAD_PX + TOP * 33),
  /** Tarjetas y barras de la semana (140 px) */
  study: { wide: 66 + 8 + 140 + 24, narrow: 2 * 66 + 10 + 8 + 140 + 24 },
} satisfies Record<string, SkeletonHeight>;
export type SkeletonKind = keyof typeof SKELETON_PX;
