/**
 * Filtros de "Conseguir repertorios". Funciones puras: la pantalla solo las usa.
 * Entre filtros se cumplen todos; entre creadores, cualquiera. Estado vacío = todo.
 */
import type { Color } from './repertoire';
import { LICHESS_SOURCE, type FirstMove, type Partner, type PartnerCourse } from '../data/partners';

export interface FilterState {
  /** Texto libre: cada palabra debe aparecer en el curso */
  query: string;
  color: Color | null;
  firstMove: FirstMove | null;
  /** Ids de creadores (partners y, si se marca, LICHESS_SOURCE) */
  creators: string[];
}

export const EMPTY_FILTER: FilterState = { query: '', color: null, firstMove: null, creators: [] };

export interface Hit {
  partner: Partner;
  course: PartnerCourse;
}

/** Opciones del desplegable Apertura: la jugada inicial y, si importa, el color que juega el repertorio */
export interface AperturaOption {
  id: string;
  firstMove: FirstMove;
  color: Color | null;
}

export const APERTURAS: AperturaOption[] = [
  { id: 'juego-e4', firstMove: 'e4', color: 'white' },
  { id: 'contra-e4', firstMove: 'e4', color: 'black' },
  { id: 'peon-rey', firstMove: 'e4', color: null },
  { id: 'juego-d4', firstMove: 'd4', color: 'white' },
  { id: 'contra-d4', firstMove: 'd4', color: 'black' },
  { id: 'peon-dama', firstMove: 'd4', color: null },
  { id: 'otras', firstMove: 'other', color: null },
];

/** Sin tildes ni mayúsculas, para comparar textos */
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

const words = (query: string) => normalize(query).split(/\s+/).filter(Boolean);

const haystack = (p: Partner, c: PartnerCourse) =>
  normalize([c.title, c.description, c.opening, ...(c.aliases ?? []), p.brand, p.name].join(' '));

/** Si el creador pasa el filtro de creadores (sin creadores marcados, pasan todos) */
const creatorOk = (s: FilterState, partnerId: string) => s.creators.length === 0 || s.creators.includes(partnerId);

export function matches(p: Partner, c: PartnerCourse, s: FilterState): boolean {
  if (!creatorOk(s, p.id)) return false;
  if (s.color && c.color !== s.color) return false;
  if (s.firstMove && !c.firstMoves.includes(s.firstMove)) return false;
  const ws = words(s.query);
  if (ws.length > 0) {
    const text = haystack(p, c);
    if (!ws.every((w) => text.includes(w))) return false;
  }
  return true;
}

/** Cursos de los partners que cumplen el estado, en el orden de `partners` */
export function filterCourses(partners: Partner[], s: FilterState): Hit[] {
  return partners.flatMap((p) => p.courses.filter((c) => matches(p, c, s)).map((course) => ({ partner: p, course })));
}

/** Cuántos cursos habría si la opción aplicara `patch` y los demás filtros siguieran igual */
export const countWith = (partners: Partner[], s: FilterState, patch: Partial<FilterState>) =>
  filterCourses(partners, { ...s, ...patch }).length;

/** Una opción sin resultados se desactiva, salvo que esté marcada para poder quitarla */
export const isDisabled = (count: number, active: boolean) => count === 0 && !active;

export const aperturaActiva = (s: FilterState, o: AperturaOption) =>
  s.firstMove === o.firstMove && (o.color === null || s.color === o.color);

export function toggleApertura(s: FilterState, o: AperturaOption): FilterState {
  if (aperturaActiva(s, o)) return { ...s, firstMove: null, color: o.color ? null : s.color };
  return { ...s, firstMove: o.firstMove, color: o.color ?? s.color };
}

export function toggleColor(s: FilterState, color: Color): FilterState {
  return { ...s, color: s.color === color ? null : color };
}

export function toggleCreator(s: FilterState, id: string): FilterState {
  return { ...s, creators: s.creators.includes(id) ? s.creators.filter((x) => x !== id) : [...s.creators, id] };
}

export const hasFilters = (s: FilterState) =>
  s.query.trim() !== '' || s.color !== null || s.firstMove !== null || s.creators.length > 0;

/**
 * Partner destacado: el único creador marcado (sin contar Lichess) o, si no hay uno solo, el marcado como featured.
 * Solo se destaca si tiene cursos en el resultado. Nunca hay más de uno.
 */
export function featuredPartnerId(partners: Partner[], s: FilterState, hits: Hit[]): string | null {
  const marcados = s.creators.filter((id) => id !== LICHESS_SOURCE);
  const id = marcados.length === 1 ? marcados[0] : partners.find((p) => p.featured)?.id;
  if (!id) return null;
  return hits.some((h) => h.partner.id === id) ? id : null;
}

/** La tarjeta de Lichess sale si no hay creadores marcados o si Lichess está marcado */
export const showLichessCard = (s: FilterState) => s.creators.length === 0 || s.creators.includes(LICHESS_SOURCE);

/** Solo Lichess marcado: sin cursos y sin aviso de vacío */
export const onlyLichess = (s: FilterState) => s.creators.length > 0 && s.creators.every((id) => id === LICHESS_SOURCE);
