import { describe, expect, it } from 'vitest';
import { PARTNERS, LICHESS_SOURCE, type Partner } from '../data/partners';
import {
  APERTURAS, EMPTY_FILTER, countWith, featuredPartnerId, filterCourses, hasFilters, isDisabled, normalize,
  onlyLichess, showLichessCard, toggleApertura, toggleColor, toggleCreator, type FilterState,
} from './getMoreFilter';

const ANDRES = 'andres-guerrero';
const titles = (s: FilterState, partners = PARTNERS) => filterCourses(partners, s).map((h) => h.course.title);

/** Partner ficticio, solo para probar que el destacado sigue al creador marcado */
const FAKE: Partner = {
  id: 'ficticio',
  brand: 'Canal Ficticio',
  name: 'Persona Ficticia',
  freeTitle: 'Gratis',
  promo: { text: 'Más', links: [] },
  courses: [{ study: 'AAAAAAAA', title: 'Curso de prueba', description: 'Solo para la prueba', color: 'white', firstMoves: ['d4'], opening: 'Londres' }],
};

describe('filtros de Conseguir repertorios', () => {
  it('sin filtros salen los 6 cursos', () => {
    expect(filterCourses(PARTNERS, EMPTY_FILTER)).toHaveLength(6);
    expect(hasFilters(EMPTY_FILTER)).toBe(false);
  });

  it('Negras deja 4 y Blancas deja 2', () => {
    expect(filterCourses(PARTNERS, { ...EMPTY_FILTER, color: 'black' })).toHaveLength(4);
    expect(filterCourses(PARTNERS, { ...EMPTY_FILTER, color: 'white' })).toHaveLength(2);
  });

  it('Negras y contra 1.e4 deja 3 (la Budapest es contra 1.d4)', () => {
    const s = { ...EMPTY_FILTER, color: 'black' as const, firstMove: 'e4' as const };
    expect(filterCourses(PARTNERS, s)).toHaveLength(3);
    expect(titles({ ...EMPTY_FILTER, firstMove: 'd4' })).toEqual(['Gambito Budapest rechazado']);
  });

  it('una opción de creador combina con los demás filtros', () => {
    expect(filterCourses(PARTNERS, { ...EMPTY_FILTER, creators: [ANDRES], color: 'white' })).toHaveLength(2);
    expect(filterCourses(PARTNERS, { ...EMPTY_FILTER, creators: [LICHESS_SOURCE] })).toHaveLength(0);
  });

  it('entre creadores vale cualquiera, pero el resto de filtros se cumplen a la vez', () => {
    const otro: Partner = { ...FAKE, courses: [{ ...FAKE.courses[0], color: 'black', firstMoves: ['e4'] }] };
    const s = { ...EMPTY_FILTER, creators: [ANDRES, otro.id], color: 'black' as const };
    expect(filterCourses([...PARTNERS, otro], s)).toHaveLength(5);
  });

  it('la búsqueda ignora tildes y mayúsculas', () => {
    expect(titles({ ...EMPTY_FILTER, query: 'espanola' })).toEqual(['Cómo enfrentar la Apertura Española']);
    expect(titles({ ...EMPTY_FILTER, query: 'ESPAÑOLA' })).toEqual(['Cómo enfrentar la Apertura Española']);
    expect(normalize('Ruy López')).toBe('ruy lopez');
  });

  it('la búsqueda encuentra alias y nombres en inglés', () => {
    expect(titles({ ...EMPTY_FILTER, query: 'fried liver' })).toEqual(['El Hígado Frito con negras']);
    expect(titles({ ...EMPTY_FILTER, query: 'french' })).toEqual(['Defensa Francesa, enroque prematuro y sacrificio griego']);
    expect(titles({ ...EMPTY_FILTER, query: 'ruy lopez' })).toEqual(['Cómo enfrentar la Apertura Española']);
  });

  it('el alias Italiana del Hígado Frito también sale al buscar Italiana', () => {
    expect(titles({ ...EMPTY_FILTER, query: 'italiana' })).toHaveLength(2);
  });

  it('cada palabra de la búsqueda tiene que aparecer', () => {
    expect(titles({ ...EMPTY_FILTER, query: 'gambito budapest' })).toEqual(['Gambito Budapest rechazado']);
    expect(titles({ ...EMPTY_FILTER, query: 'gambito española' })).toEqual([]);
  });

  it('una búsqueda sin resultados deja la lista vacía', () => {
    expect(filterCourses(PARTNERS, { ...EMPTY_FILTER, query: 'xyzzy' })).toEqual([]);
  });

  it('el recuento de cada opción aplica los demás filtros', () => {
    expect(countWith(PARTNERS, EMPTY_FILTER, { color: 'black' })).toBe(4);
    expect(countWith(PARTNERS, { ...EMPTY_FILTER, firstMove: 'e4' }, { color: 'black' })).toBe(3);
    expect(countWith(PARTNERS, { ...EMPTY_FILTER, query: 'italiana' }, { firstMove: 'd4' })).toBe(0);
    expect(countWith(PARTNERS, EMPTY_FILTER, { creators: [ANDRES] })).toBe(6);
  });

  it('una opción con 0 resultados se desactiva salvo que esté marcada', () => {
    expect(isDisabled(0, false)).toBe(true);
    expect(isDisabled(0, true)).toBe(false);
    expect(isDisabled(2, false)).toBe(false);
  });

  it('Blancas y Negras son excluyentes y tocar el activo lo quita', () => {
    const negras = toggleColor(EMPTY_FILTER, 'black');
    expect(negras.color).toBe('black');
    expect(toggleColor(negras, 'white').color).toBe('white');
    expect(toggleColor(negras, 'black').color).toBeNull();
  });

  it('Apertura fija la jugada y el color, y se quita tocándola otra vez', () => {
    const juegoE4 = APERTURAS.find((o) => o.id === 'juego-e4')!;
    const on = toggleApertura(EMPTY_FILTER, juegoE4);
    expect(on).toMatchObject({ firstMove: 'e4', color: 'white' });
    expect(toggleApertura(on, juegoE4)).toMatchObject({ firstMove: null, color: null });
    const peonRey = APERTURAS.find((o) => o.id === 'peon-rey')!;
    expect(toggleApertura({ ...EMPTY_FILTER, color: 'black' }, peonRey)).toMatchObject({ firstMove: 'e4', color: 'black' });
  });

  it('un creador se marca y se desmarca', () => {
    const on = toggleCreator(EMPTY_FILTER, ANDRES);
    expect(on.creators).toEqual([ANDRES]);
    expect(toggleCreator(on, ANDRES).creators).toEqual([]);
  });

  it('solo Lichess marcado no muestra cursos y sí su tarjeta', () => {
    const s = toggleCreator(EMPTY_FILTER, LICHESS_SOURCE);
    expect(filterCourses(PARTNERS, s)).toEqual([]);
    expect(showLichessCard(s)).toBe(true);
    expect(onlyLichess(s)).toBe(true);
    expect(showLichessCard(toggleCreator(EMPTY_FILTER, ANDRES))).toBe(false);
    expect(showLichessCard(EMPTY_FILTER)).toBe(false);
  });
});

describe('destacado', () => {
  it('sin creador marcado destaca al featured si tiene cursos', () => {
    expect(featuredPartnerId(PARTNERS, EMPTY_FILTER, filterCourses(PARTNERS, EMPTY_FILTER))).toBe(ANDRES);
  });

  it('sin cursos en el resultado no destaca a nadie', () => {
    const s = { ...EMPTY_FILTER, query: 'xyzzy' };
    expect(featuredPartnerId(PARTNERS, s, filterCourses(PARTNERS, s))).toBeNull();
  });

  it('solo Lichess marcado quita el destacado', () => {
    const s = toggleCreator(EMPTY_FILTER, LICHESS_SOURCE);
    expect(featuredPartnerId(PARTNERS, s, filterCourses(PARTNERS, s))).toBeNull();
  });

  it('con un segundo creador marcado (ficticio) destaca al que está solo marcado', () => {
    const partners = [...PARTNERS, FAKE];
    const s = toggleCreator(EMPTY_FILTER, FAKE.id);
    expect(featuredPartnerId(partners, s, filterCourses(partners, s))).toBe(FAKE.id);
  });

  it('con varios creadores marcados vuelve al featured, y nunca hay más de uno', () => {
    const partners = [...PARTNERS, FAKE];
    const s = { ...EMPTY_FILTER, creators: [ANDRES, FAKE.id] };
    expect(featuredPartnerId(partners, s, filterCourses(partners, s))).toBe(ANDRES);
  });
});
