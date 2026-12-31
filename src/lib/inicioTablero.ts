/**
 * Tablero de la página de presentación sin cuenta: la línea jugable del Hígado Frito
 * y los fotogramas de la animación de la cabecera. Sin dependencias: solo mueve piezas,
 * porque la línea no tiene enroques, capturas al paso ni coronaciones.
 */

export type Tablero = Record<string, string>;
type Movimiento = [string, string];

const COLUMNAS = 'abcdefgh';
const FILAS_ORDEN = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];

export function tableroInicial(): Tablero {
  const b: Tablero = {};
  for (let i = 0; i < 8; i++) {
    const c = COLUMNAS[i];
    b[`${c}1`] = `w${FILAS_ORDEN[i]}`;
    b[`${c}2`] = 'wP';
    b[`${c}7`] = 'bP';
    b[`${c}8`] = `b${FILAS_ORDEN[i]}`;
  }
  return b;
}

/** Mueve la pieza de `de` a `a`, machacando lo que hubiera en `a`. No modifica `b`. */
export function mueve(b: Tablero, de: string, a: string): Tablero {
  const n: Tablero = { ...b };
  n[a] = n[de];
  delete n[de];
  return n;
}

export function aplica(b: Tablero, lista: readonly Movimiento[]): Tablero {
  return lista.reduce((acc, [de, a]) => mueve(acc, de, a), b);
}

/** 1.e4 e5 2.Cf3 Cc6 3.Ac4 Cf6: se juega solo, y el usuario empieza en la jugada 4. */
export const PREVIO: readonly Movimiento[] = [
  ['e2', 'e4'], ['e7', 'e5'], ['g1', 'f3'], ['b8', 'c6'], ['f1', 'c4'], ['g8', 'f6'],
];

export interface Paso {
  /** Jugada del usuario (blancas): origen y destino. */
  w: Movimiento;
  /** Respuesta del rival, si la hay. */
  r?: Movimiento;
  /** Nombre de la jugada en notación española, para el texto. */
  san: string;
}

export const PASOS: readonly Paso[] = [
  { w: ['f3', 'g5'], r: ['d7', 'd5'], san: 'Cg5' },
  { w: ['e4', 'd5'], r: ['f6', 'd5'], san: 'exd5' },
  { w: ['g5', 'f7'], r: ['e8', 'f7'], san: 'Cxf7' },
  { w: ['d1', 'f3'], r: ['f7', 'e6'], san: 'Df3+' },
  { w: ['b1', 'c3'], san: 'Cc3' },
];

export interface Juego {
  b: Tablero;
  /** Índice del paso actual en PASOS. */
  idx: number;
  /** Pieza seleccionada por el usuario. */
  sel: string | null;
  /** Casilla de origen marcada como pista. */
  pista: string | null;
  /** Respuesta del rival pendiente de aplicar (hay un retardo visual). */
  respuesta: Movimiento | null;
  fin: boolean;
}

export function juegoInicial(): Juego {
  return { b: aplica(tableroInicial(), PREVIO), idx: 0, sel: null, pista: null, respuesta: null, fin: false };
}

export type Evento = 'sel' | 'bien' | 'mal' | 'nada' | 'fin';

/** Un clic en una casilla del tablero del usuario. */
export function clicJuego(j: Juego, sq: string): { juego: Juego; evento: Evento } {
  if (j.fin || j.respuesta) return { juego: j, evento: 'nada' };
  const paso = PASOS[j.idx];
  const pieza = j.b[sq];
  if (pieza && pieza[0] === 'w') {
    return { juego: { ...j, sel: sq, pista: null }, evento: 'sel' };
  }
  if (!j.sel) return { juego: j, evento: 'nada' };
  const de = j.sel;
  if (de === paso.w[0] && sq === paso.w[1]) {
    const b = mueve(j.b, de, sq);
    if (paso.r) {
      return { juego: { ...j, b, sel: null, pista: null, respuesta: paso.r, idx: j.idx + 1 }, evento: 'bien' };
    }
    return { juego: { ...j, b, sel: null, pista: null, idx: j.idx + 1, fin: true }, evento: 'fin' };
  }
  return { juego: { ...j, sel: null }, evento: 'mal' };
}

/** Aplica la respuesta del rival pendiente. */
export function respondeRival(j: Juego): Juego {
  if (!j.respuesta) return j;
  const b = mueve(j.b, j.respuesta[0], j.respuesta[1]);
  return { ...j, b, respuesta: null, fin: j.idx >= PASOS.length };
}

export function pista(j: Juego): Juego {
  if (j.fin || j.respuesta) return j;
  return { ...j, pista: PASOS[j.idx].w[0], sel: null };
}

/** Fotogramas de la animación de la cabecera: tu partida, te sales, repaso, la aciertas. */
export interface Escena {
  tablero: Tablero;
  marcas: Record<string, 'origen' | 'destino'>;
  chip: 'tuPartida' | 'salida' | 'repaso' | 'acierto';
  texto: 'animT1' | 'animT2' | 'animT3' | 'animT4';
}

const CON_D3 = mueve(aplica(tableroInicial(), PREVIO), 'd2', 'd3');
const TRAS_PREVIO = aplica(tableroInicial(), PREVIO);

export const ESCENAS: readonly Escena[] = [
  { tablero: CON_D3, marcas: { d2: 'origen', d3: 'destino' }, chip: 'tuPartida', texto: 'animT1' },
  { tablero: CON_D3, marcas: { d2: 'origen', d3: 'destino' }, chip: 'salida', texto: 'animT2' },
  { tablero: TRAS_PREVIO, marcas: {}, chip: 'repaso', texto: 'animT3' },
  { tablero: mueve(TRAS_PREVIO, 'f3', 'g5'), marcas: { f3: 'origen', g5: 'destino' }, chip: 'acierto', texto: 'animT4' },
];
