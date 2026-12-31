import { describe, expect, it } from 'vitest';
import {
  CICLO, FOTOGRAMA_FIJO, LINEA, PREVIA, esTurnoUsuario, evaluaJugada, jugadaLibro, posicionLinea,
} from './inicioEscenas';

const COLOCACION_IT = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R';
const COLOCACION_D3 = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R';

describe('línea jugable del Hígado Frito', () => {
  it('tras 3...Cf6 la posición es la del libro', () => {
    expect(posicionLinea(PREVIA).fen.split(' ')[0]).toBe(COLOCACION_IT);
  });

  it('te toca en blancas desde la jugada 4', () => {
    expect(esTurnoUsuario(PREVIA)).toBe(true);
    expect(esTurnoUsuario(PREVIA + 1)).toBe(false);
    expect(esTurnoUsuario(LINEA.length - 1)).toBe(true);
    expect(esTurnoUsuario(LINEA.length)).toBe(false);
  });

  it('4.Cg5 es la jugada del libro en esa posición', () => {
    expect(jugadaLibro(PREVIA)).toEqual({ from: 'f3', to: 'g5' });
  });

  it('acepta la jugada buena y rechaza una mala', () => {
    expect(evaluaJugada(PREVIA, 'f3', 'g5')).toBe('bien');
    expect(evaluaJugada(PREVIA, 'b1', 'c3')).toBe('mal');
    expect(evaluaJugada(PREVIA, 'f3', 'e5')).toBe('mal');
  });

  it('la línea llega entera a 8.Cc3', () => {
    expect(posicionLinea(LINEA.length).last).toEqual(['b1', 'c3']);
  });
});

describe('bucle de la cabecera', () => {
  it('muestra la partida, la salida, el repaso y la acierto en ese orden', () => {
    const escenas = [...new Set(CICLO.map((f) => f.escena))];
    expect(escenas).toEqual([0, 1, 2, 3]);
    expect(CICLO.map((f) => f.escena)).toEqual([...CICLO.map((f) => f.escena)].sort((a, b) => a - b));
  });

  it('en la escena de la salida está 4.d3 con las dos flechas', () => {
    const f = CICLO[FOTOGRAMA_FIJO];
    expect(f.escena).toBe(1);
    expect(f.fen.split(' ')[0]).toBe(COLOCACION_D3);
    expect(f.flechas).toEqual([
      { orig: 'd2', dest: 'd3', brush: 'red' },
      { orig: 'f3', dest: 'g5', brush: 'green' },
    ]);
  });

  it('el repaso muestra la posición del libro sin flechas, y la acierto la jugada 4.Cg5', () => {
    const repaso = CICLO.find((f) => f.escena === 2)!;
    expect(repaso.fen.split(' ')[0]).toBe(COLOCACION_IT);
    expect(repaso.flechas).toBeUndefined();
    const acierto = CICLO.find((f) => f.escena === 3)!;
    expect(acierto.last).toEqual(['f3', 'g5']);
  });

  it('dura unos 13 segundos', () => {
    const total = CICLO.reduce((s, f) => s + f.ms, 0);
    expect(total).toBeGreaterThan(12000);
    expect(total).toBeLessThan(15000);
  });
});
