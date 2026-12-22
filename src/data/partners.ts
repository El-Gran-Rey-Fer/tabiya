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
        { label: 'Academia de Andrés', url: 'https://www.ajedrezguerrero.com/academia' },
        { label: 'Cursos de Andrés', url: 'https://www.ajedrezguerrero.com/cursos' },
      ],
    },
    courses: [
      { study: 'UckofuiG', title: 'Ataque 150 contra negras que no enrocan', description: 'Contra las negras que no enrocan.', color: 'white', firstMoves: ['e4'], opening: 'Pirc y Moderna', fen: 'rnbqk2r/ppp1ppbp/3p1np1/8/3PP3/2N1B3/PPPQ1PPP/R3KBNR b KQkq - 3 5' },
      { study: '6IhAeboC', title: 'Gambito Budapest rechazado', description: 'Qué jugar cuando las blancas rechazan tu Budapest.', color: 'black', firstMoves: ['d4'], opening: 'Gambito Budapest', fen: 'rnbqk2r/pppp1ppp/5n2/2bPp3/2P5/8/PP2PPPP/RNBQKBNR w KQkq - 1 4' },
      { study: 'UxTn81wS', title: 'El Hígado Frito con negras', description: 'El Hígado Frito, jugado con negras.', color: 'black', firstMoves: ['e4'], opening: 'Dos Caballos', aliases: ['Fried Liver', 'Italiana'], fen: 'r1bqkb1r/ppp2ppp/5n2/n2Pp1N1/2B5/8/PPPP1PPP/RNBQK2R w KQkq - 1 6' },
      { study: 'hZOPK71d', title: 'Defensa Francesa, enroque prematuro y sacrificio griego', description: 'Contra la Francesa con enroque rápido.', color: 'white', firstMoves: ['e4'], opening: 'Defensa Francesa', aliases: ['French'], fen: 'rnbqk2r/pppnbppp/4p3/3pP1B1/3P4/2N5/PPP2PPP/R2QKBNR w KQkq - 1 6' },
      { study: 'MsvJU9Pj/NVYENiZ1', title: 'Cómo enfrentar la Apertura Española', description: 'Qué jugar contra la Española.', color: 'black', firstMoves: ['e4'], opening: 'Apertura Española', aliases: ['Ruy López', 'Spanish'], fen: 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3' },
      { study: 'l6epcBjS/c7Ol5sLG', title: 'Cómo enfrentar la Apertura Italiana', description: 'Qué jugar contra la Italiana.', color: 'black', firstMoves: ['e4'], opening: 'Apertura Italiana', aliases: ['Giuoco Piano', 'Italian'], fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3' },
    ],
  },
];
