/**
 * Datos de la página de presentación sin cuenta, calculados con chessops:
 * - la línea jugable del Hígado Frito (la jugada del libro, por posición);
 * - los fotogramas del bucle de la cabecera (tu partida, te saliste, repaso, acertada).
 */
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeSquare } from 'chessops/util';

export type Par = [string, string];
export interface Flecha { orig: string; dest: string; brush: 'green' | 'red' }

/** 1.e4 e5 2.Cf3 Cc6 3.Ac4 Cf6 4.Cg5 d5 5.exd5 Cxd5 6.Cxf7 Rxf7 7.Df3+ Re6 8.Cc3 (en inglés, como chessops). */
export const LINEA = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Nxd5', 'Nxf7', 'Kxf7', 'Qf3+', 'Ke6', 'Nc3'];
/** Semijugadas antes de que te toque: tras 3...Cf6. */
export const PREVIA = 6;

/** Posición tras jugar las primeras `n` semijugadas de `lista`. */
function tras(lista: readonly string[], n: number): { fen: string; last?: Par } {
  const pos = Chess.default();
  let last: Par | undefined;
  for (let i = 0; i < n; i++) {
    const m = parseSan(pos, lista[i]);
    if (!m || !('from' in m)) throw new Error(`Jugada no válida: ${lista[i]}`);
    last = [makeSquare(m.from), makeSquare(m.to)];
    pos.play(m);
  }
  return { fen: makeFen(pos.toSetup()), last };
}

/** Posición de la línea tras `n` semijugadas. */
export function posicionLinea(n: number): { fen: string; last?: Par } {
  return tras(LINEA, n);
}

/** Jugada del libro en la semijugada `n` (de origen y destino, en la posición de entonces). */
export function jugadaLibro(n: number): { from: string; to: string } {
  const pos = Chess.default();
  for (let i = 0; i < n; i++) pos.play(parseSan(pos, LINEA[i])!);
  const m = parseSan(pos, LINEA[n]);
  if (!m || !('from' in m)) throw new Error(`Jugada no válida en ${n}`);
  return { from: makeSquare(m.from), to: makeSquare(m.to) };
}

/** Te toca mover en la semijugada `n`: blancas, desde la cuarta jugada. */
export function esTurnoUsuario(n: number): boolean {
  return n >= PREVIA && n % 2 === 0 && n < LINEA.length;
}

/** Acierto o fallo en la semijugada `n`. */
export function evaluaJugada(n: number, orig: string, dest: string): 'bien' | 'mal' {
  const j = jugadaLibro(n);
  return j.from === orig && j.to === dest ? 'bien' : 'mal';
}

// ---------- Bucle de la cabecera ----------

/** Tu partida de la animación: 1.e4 e5 2.Cf3 Cc6 3.Ac4 Cf6 4.d3. */
const PARTIDA = [...LINEA.slice(0, PREVIA), 'd3'];

export type Escena = 0 | 1 | 2 | 3;

export interface Fotograma {
  escena: Escena;
  fen: string;
  last?: Par;
  flechas?: Flecha[];
  /** Cuánto dura este fotograma (ms). */
  ms: number;
}

function construyeCiclo(): Fotograma[] {
  const out: Fotograma[] = [];
  // Tu partida: cada jugada 600 ms.
  for (let k = 0; k < PARTIDA.length; k++) {
    const p = tras(PARTIDA, k);
    out.push({ escena: 0, fen: p.fen, last: p.last, ms: 600 });
  }
  // Te saliste: en 4.d3, la flecha roja del d3 y la verde del Cg5 del libro.
  const d3 = tras(PARTIDA, PARTIDA.length);
  out.push({
    escena: 1, fen: d3.fen, last: d3.last, ms: 3500,
    flechas: [{ orig: 'd2', dest: 'd3', brush: 'red' }, { orig: 'f3', dest: 'g5', brush: 'green' }],
  });
  // Tu repaso: vuelve la posición del libro, sin flechas.
  const previa = posicionLinea(PREVIA);
  out.push({ escena: 2, fen: previa.fen, ms: 2500 });
  // Acertada: 4.Cg5.
  const ok = posicionLinea(PREVIA + 1);
  out.push({ escena: 3, fen: ok.fen, last: ok.last, ms: 3000 });
  return out;
}

export const CICLO: readonly Fotograma[] = construyeCiclo();

/** Índice del fotograma que muestra "Te saliste" (para el movimiento reducido). */
export const FOTOGRAMA_FIJO = CICLO.findIndex((f) => f.escena === 1);
