import { describe, expect, it } from 'vitest';
import { clicJuego, juegoInicial, pista, respondeRival, tableroInicial, mueve, ESCENAS, type Juego } from './inicioTablero';

// Pulsa origen y destino y devuelve el resultado.
function jugar(j: Juego, de: string, a: string) {
  const primero = clicJuego(j, de);
  return clicJuego(primero.juego, a);
}

describe('tablero inicial y movimientos', () => {
  it('pone las 32 piezas y mueve sin tocar el original', () => {
    const b = tableroInicial();
    expect(Object.keys(b)).toHaveLength(32);
    const n = mueve(b, 'e2', 'e4');
    expect(n.e4).toBe('wP');
    expect(n.e2).toBeUndefined();
    expect(b.e2).toBe('wP');
  });
});

describe('línea jugable del Hígado Frito', () => {
  it('empieza en la jugada 4 con blancas y el tablero tras 3...Cf6', () => {
    const j = juegoInicial();
    expect(j.idx).toBe(0);
    expect(j.b.g8).toBeUndefined();
    expect(j.b.f6).toBe('bN');
    expect(j.b.f3).toBe('wN');
  });

  it('acepta la jugada del libro y la respuesta del rival queda pendiente', () => {
    const r = jugar(juegoInicial(), 'f3', 'g5');
    expect(r.evento).toBe('bien');
    expect(r.juego.b.g5).toBe('wN');
    expect(r.juego.respuesta).toEqual(['d7', 'd5']);
    const tras = respondeRival(r.juego);
    expect(tras.b.d5).toBe('bP');
    expect(tras.respuesta).toBeNull();
  });

  it('rechaza una jugada que no es la del libro y no cambia el tablero', () => {
    const j = juegoInicial();
    const r = jugar(j, 'b1', 'c3');
    expect(r.evento).toBe('mal');
    expect(r.juego.b).toEqual(j.b);
  });

  it('no deja mover mientras espera la respuesta del rival', () => {
    const r = jugar(juegoInicial(), 'f3', 'g5');
    expect(clicJuego(r.juego, 'e4').evento).toBe('nada');
  });

  it('se puede jugar entera y termina en la jugada 8', () => {
    let j = juegoInicial();
    for (let i = 0; i < 5; i++) {
      const paso = [
        ['f3', 'g5'], ['e4', 'd5'], ['g5', 'f7'], ['d1', 'f3'], ['b1', 'c3'],
      ][i];
      const r = jugar(j, paso[0], paso[1]);
      expect(['bien', 'fin']).toContain(r.evento);
      j = r.evento === 'bien' ? respondeRival(r.juego) : r.juego;
    }
    expect(j.fin).toBe(true);
    expect(j.b.c3).toBe('wN');
    expect(j.b.e6).toBe('bK');
  });

  it('la pista marca la pieza que se juega', () => {
    expect(pista(juegoInicial()).pista).toBe('f3');
  });
});

describe('animación de la cabecera', () => {
  it('tiene cuatro escenas en orden: tu partida, te sales, repaso, la aciertas', () => {
    expect(ESCENAS.map((e) => e.chip)).toEqual(['tuPartida', 'salida', 'repaso', 'acierto']);
    expect(ESCENAS[0].tablero.d3).toBe('wP');
    expect(ESCENAS[3].tablero.g5).toBe('wN');
  });
});
