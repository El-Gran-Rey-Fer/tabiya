import type { Color } from './repertoire';

/**
 * Repertorio de ejemplo que se ofrece en la primera pantalla, para que una
 * cuenta nueva tenga algo que entrenar desde el minuto uno.
 * - Un estudio público de Lichess: se descarga de Lichess al pulsar, igual que
 *   si el usuario pegara el enlace. Se enlaza el estudio para citar al autor.
 * - O un PGN propio en public/regalo/, siempre con permiso del autor.
 * Mientras sea null, la tarjeta no aparece.
 */
export interface Gift {
  name: string;
  color: Color;
  /** Página para citar el origen (el estudio de Lichess o la web del autor) */
  url: string;
  /** Autor, si se conoce y se quiere nombrar */
  author?: string;
  /** Id del estudio de Lichess (lichess.org/study/<id>) */
  lichessStudy?: string;
  /** O ruta del PGN dentro de public/, p. ej. /regalo/repertorio.pgn */
  pgn?: string;
}

export const GIFT: Gift | null = {
  name: 'Sistema Londres',
  color: 'white',
  url: 'https://lichess.org/study/2JswFuVw',
  lichessStudy: '2JswFuVw',
};
