import type { Color } from './repertoire';

/**
 * Repertorio de regalo que se ofrece en la primera pantalla. El PGN va en
 * public/regalo/ y siempre con el permiso del autor, que sale citado.
 * Mientras sea null, la tarjeta no aparece.
 */
export interface Gift {
  name: string;
  color: Color;
  author: string;
  /** Página del autor, para citarle */
  url: string;
  /** Ruta del PGN dentro de public/, p. ej. /regalo/repertorio.pgn */
  pgn: string;
}

export const GIFT: Gift | null = null;
