/**
 * Partners de "Conseguir más repertorios": autores que ofrecen cursos o estudios gratuitos.
 * Para añadir uno basta con sumar un objeto a PARTNERS; la pantalla no se toca.
 */
import type { Color } from '../lib/repertoire';

/** Primera jugada del curso: 1.e4, 1.d4 u otra. Un curso puede servir para varias */
export type FirstMove = 'e4' | 'd4' | 'other';

export interface PartnerCourse {
  /** Id del estudio de Lichess, con capítulo si el enlace lo lleva (se importa el estudio entero) */
  study: string;
  /** Nombre con el que se guarda el repertorio */
  title: string;
  /** Una línea de descripción */
  description: string;
  /** Color con el que se juega el repertorio. Sale en la insignia de la tarjeta y en el filtro Blancas/Negras */
  color: Color;
  /** Primeras jugadas contra las que sirve el curso (para el filtro Apertura) */
  firstMoves: FirstMove[];
  /** Nombre de la apertura, buscable */
  opening: string;
  /** Otros nombres de la apertura, buscables (por ejemplo, el nombre en inglés) */
  aliases?: string[];
  /** Posición clave del curso (FEN), para dibujar un mini tablero en la tarjeta */
  fen?: string;
  /** Nombre del curso de pago del que sale este repertorio, si se conoce (no inventar) */
  curso?: string;
  /** Usuario de Lichess que firma el estudio, si el que lo recomienda no es su autor */
  author?: string;
}

export interface PartnerLink {
  label: string;
  url: string;
}

export interface Partner {
  id: string;
  /** Marca con la que se ve en la pantalla (canal o academia). Es también el nombre del filtro */
  brand: string;
  /** Persona que da los cursos */
  name: string;
  /** Si va destacado en el catálogo cuando no hay un creador concreto marcado */
  featured?: boolean;
  /** Foto (ruta o URL https). Sin foto se muestran las iniciales */
  photo?: string;
  /** Título del bloque de cursos gratuitos */
  freeTitle: string;
  /** Promoción de sus cursos de pago: pregunta y enlaces */
  promo: { text: string; links: PartnerLink[] };
  courses: PartnerCourse[];
}

export const LICHESS_STUDY_URL = 'https://lichess.org/study';

/** Fuente de los estudios de Lichess (no es un partner: es el buscador, en su propia tarjeta) */
export const LICHESS_SOURCE = 'lichess';

export const studyUrl = (study: string) => `${LICHESS_STUDY_URL}/${study}`;

export const PARTNERS: Partner[] = [
  {
    id: 'andres-guerrero',
    brand: 'Ajedrez Guerrero',
    name: 'Andrés Guerrero',
    featured: true,
    photo: '/andres-guerrero.jpg',
    freeTitle: 'Repertorios gratuitos',
    promo: {
      text: '¿Más cursos de Andrés?',
      links: [
        { label: 'Academia', url: 'https://www.ajedrezguerrero.com/academia' },
        { label: 'Cursos', url: 'https://www.ajedrezguerrero.com/cursos' },
      ],
    },
    courses: [
      { study: '6IhAeboC', title: 'Gambito Budapest rechazado', description: 'Qué jugar cuando las blancas rechazan tu Budapest.', color: 'black', firstMoves: ['d4'], opening: 'Gambito Budapest', fen: 'rnbqk2r/pppp1ppp/5n2/2bPp3/2P5/8/PP2PPPP/RNBQKBNR w KQkq - 1 4' },
      { study: 'UxTn81wS', title: 'El Hígado Frito con negras', description: 'El Hígado Frito, jugado con negras.', color: 'black', firstMoves: ['e4'], opening: 'Dos Caballos', aliases: ['Fried Liver', 'Italiana'], fen: 'r1bqkb1r/ppp2ppp/5n2/n2Pp1N1/2B5/8/PPPP1PPP/RNBQK2R w KQkq - 1 6' },
      { study: 'hZOPK71d', title: 'Defensa Francesa, enroque prematuro y sacrificio griego', description: 'Contra la Francesa con enroque rápido.', color: 'white', firstMoves: ['e4'], opening: 'Defensa Francesa', aliases: ['French'], fen: 'rnbqk2r/pppnbppp/4p3/3pP1B1/3P4/2N5/PPP2PPP/R2QKBNR w KQkq - 1 6' },
      { study: 'MsvJU9Pj/NVYENiZ1', title: 'Cómo enfrentar la Apertura Española', description: 'Qué jugar contra la Española.', color: 'black', firstMoves: ['e4'], opening: 'Apertura Española', aliases: ['Ruy López', 'Spanish'], fen: 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3' },
      { study: 'l6epcBjS/c7Ol5sLG', title: 'Cómo enfrentar la Apertura Italiana', description: 'Qué jugar contra la Italiana.', color: 'black', firstMoves: ['e4'], opening: 'Apertura Italiana', aliases: ['Giuoco Piano', 'Italian'], fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3' },
    ],
  },
];

/**
 * Estudios públicos de Lichess que recomienda Tabiya: su autor permite descargarlos.
 * Van aparte de PARTNERS porque no tienen pestaña propia: salen en la de Lichess, que es su id.
 */
export const LICHESS_PICKS: Partner = {
  id: LICHESS_SOURCE,
  brand: 'Lichess',
  name: 'Estudios recomendados',
  photo: '/lichess-logo.png',
  freeTitle: 'Estudios recomendados',
  promo: { text: '', links: [] },
  courses: [
    { study: 'OAlZZKi1', author: 'Derrick1Rose', title: 'Catalán (Derrick1Rose)', description: 'La Catalana con blancas. Comentarios en inglés.', color: 'white', firstMoves: ['d4'], opening: 'Apertura Catalana', aliases: ['Catalan', 'Catalana'], fen: 'rnbqkb1r/ppp2ppp/4pn2/3p4/2PP4/6P1/PP2PPBP/RNBQK1NR b KQkq - 1 4' },
    { study: '0uRBskUV', author: 'Bosburp', title: 'Gambito de dama (Bosburp)', description: 'Repertorio completo con 1.d4 y 2.c4. Comentarios en inglés.', color: 'white', firstMoves: ['d4'], opening: 'Gambito de Dama', aliases: ["Queen's Gambit"], fen: 'rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq - 0 2' },
    { study: 'UPHk9bvW', author: 'raeyment', title: 'Vienesa (raeyment)', description: 'La Vienesa y su gambito, en pocas líneas. Comentarios en inglés.', color: 'white', firstMoves: ['e4'], opening: 'Apertura Vienesa', aliases: ['Vienna', 'Gambito Vienés'], fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/2N5/PPPP1PPP/R1BQKBNR b KQkq - 1 2' },
    { study: '8mtnMdsO', author: 'Chess16723', title: 'Holandesa (Chess16723)', description: 'La Holandesa contra 1.d4. Comentarios en inglés.', color: 'black', firstMoves: ['d4'], opening: 'Defensa Holandesa', aliases: ['Dutch'], fen: 'rnbqkbnr/ppppp1pp/8/5p2/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2' },
  ],
};

/** Todo lo que se puede añadir: los cursos de los partners y los estudios recomendados. */
export const CATALOG: Partner[] = [...PARTNERS, LICHESS_PICKS];
