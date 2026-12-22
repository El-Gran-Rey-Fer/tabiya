/**
 * Partners de "Conseguir más repertorios": autores que ofrecen cursos o estudios gratuitos.
 * Para añadir uno basta con sumar un objeto a PARTNERS; la pantalla no se toca.
 */
import type { Color } from '../lib/repertoire';

export interface PartnerCourse {
  /** Id del estudio de Lichess, con capítulo si el enlace lo lleva (se importa el estudio entero) */
  study: string;
  /** Nombre con el que se guarda el repertorio */
  title: string;
  /** Una línea de descripción */
  description: string;
  /** Color a usar solo si no se puede deducir del estudio */
  color?: Color;
}

export interface PartnerLink {
  label: string;
  url: string;
}

export interface Partner {
  id: string;
  name: string;
  /** Título del bloque de cursos gratuitos */
  freeTitle: string;
  /** Promoción de sus cursos de pago: pregunta y enlaces */
  promo: { text: string; links: PartnerLink[] };
  courses: PartnerCourse[];
}

export const LICHESS_STUDY_URL = 'https://lichess.org/study';

export const studyUrl = (study: string) => `${LICHESS_STUDY_URL}/${study}`;

export const PARTNERS: Partner[] = [
  {
    id: 'andres-guerrero',
    name: 'Andrés Guerrero',
    freeTitle: 'Repertorios gratuitos de Andrés Guerrero',
    promo: {
      text: '¿Quieres más cursos de Andrés o ver la clase de este curso?',
      links: [
        { label: 'Academia de Andrés', url: 'https://www.ajedrezguerrero.com/academia' },
        { label: 'Cursos de Andrés', url: 'https://www.ajedrezguerrero.com/cursos' },
      ],
    },
    courses: [
      { study: 'UckofuiG', title: 'Ataque 150 contra negras que no enrocan', description: 'Repertorio de ataque contra las negras que no enrocan.' },
      { study: '6IhAeboC', title: 'Gambito Budapest rechazado', description: 'Línea contra el Gambito Budapest cuando se rechaza.' },
      { study: 'UxTn81wS', title: 'El Hígado Frito con negras', description: 'El Hígado Frito, explicado para jugarlo con negras.' },
      { study: 'hZOPK71d', title: 'Defensa Francesa, enroque prematuro y sacrificio griego', description: 'Cómo jugar contra la Francesa cuando se enroca pronto.' },
      { study: 'MsvJU9Pj/NVYENiZ1', title: 'Cómo enfrentar la Apertura Española', description: 'Qué jugar contra la Apertura Española.' },
      { study: 'l6epcBjS/c7Ol5sLG', title: 'Cómo enfrentar la Apertura Italiana', description: 'Qué jugar contra la Apertura Italiana.' },
    ],
  },
];
