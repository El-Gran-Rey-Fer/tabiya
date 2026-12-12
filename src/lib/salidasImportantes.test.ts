import { describe, expect, it } from 'vitest';
import { MAX_IMPORTANTES, MIN_PARTIDAS, esImportante, peso, puntuacion, salidasImportantes, tonoPuntuacion } from './salidasImportantes';

const r = (win: number, draw: number, loss: number, extra: { id?: string | number } = {}) => ({ games: win + draw + loss, win, draw, loss, id: extra.id });

describe('salidas importantes: la regla', () => {
  it('puntuación = (ganadas + tablas/2) / partidas', () => {
    expect(puntuacion(r(2, 2, 6))).toBeCloseTo(0.3);
    expect(puntuacion({ games: 0, win: 0, draw: 0, loss: 0 })).toBeUndefined();
  });

  it('con menos de 5 partidas no es importante, aunque pierdas todas', () => {
    expect(MIN_PARTIDAS).toBe(5);
    expect(esImportante(r(0, 0, 4))).toBe(false);
    expect(esImportante(r(0, 0, 5))).toBe(true);
  });

  it('justo en el 50 % no es importante; por debajo, sí', () => {
    expect(esImportante(r(3, 4, 3))).toBe(false); // 5 / 10
    expect(esImportante(r(2, 5, 3))).toBe(true); // 4,5 / 10
    expect(esImportante(r(4, 1, 5))).toBe(true); // 4,5 / 10
    expect(esImportante(r(5, 0, 5))).toBe(false);
    expect(esImportante(r(3, 0, 2))).toBe(false); // 60 %
  });

  it('el peso son los puntos que pierdes respecto a un 50 %', () => {
    expect(peso(r(0, 0, 10))).toBe(5);
    expect(peso(r(3, 4, 3))).toBe(0);
    expect(peso(r(2, 2, 6))).toBe(2);
  });

  it('ordena por peso, de más a menos (no por puntuación ni por partidas solas)', () => {
    const a = r(0, 0, 5, { id: 'a' }); // peso 2,5
    const b = r(20, 0, 40, { id: 'b' }); // 33 %, peso 10
    const c = r(1, 0, 9, { id: 'c' }); // peso 4
    expect(salidasImportantes([a, b, c]).importantes.map((x) => x.id)).toEqual(['b', 'c', 'a']);
  });

  it('con el mismo peso gana la de más partidas y luego el orden de llegada', () => {
    const a = r(0, 0, 6, { id: 'a' }); // peso 3, 6 partidas
    const b = r(2, 0, 10, { id: 'b' }); // peso 4
    const c = r(1, 0, 7, { id: 'c' }); // peso 3, 8 partidas
    const d = r(0, 0, 6, { id: 'd' }); // igual que a
    expect(salidasImportantes([a, c, d, b]).importantes.map((x) => x.id)).toEqual(['b', 'c', 'a', 'd']);
  });

  it('enseña como mucho 5 y cuenta aparte las que se repiten pero te van bien', () => {
    const malas = Array.from({ length: 7 }, (_, i) => r(0, 0, 5 + i, { id: i }));
    const buenas = [r(6, 0, 0), r(5, 5, 0), r(3, 4, 3)]; // la última, justo 50 %
    const res = salidasImportantes([...buenas, ...malas, r(0, 0, 3)]); // la última no se repite
    expect(MAX_IMPORTANTES).toBe(5);
    expect(res.importantes).toHaveLength(5);
    expect(res.importantes.map((x) => x.id)).toEqual([6, 5, 4, 3, 2]);
    expect(res.repetidasBien).toBe(3);
  });

  it('sin salidas, nada importante', () => {
    expect(salidasImportantes([])).toEqual({ importantes: [], repetidasBien: 0 });
  });

  it('la barra: rojo por debajo del 45, neutra de 45 a 55, verde por encima', () => {
    expect(tonoPuntuacion(44)).toBe('bad');
    expect(tonoPuntuacion(45)).toBe('neutral');
    expect(tonoPuntuacion(55)).toBe('neutral');
    expect(tonoPuntuacion(56)).toBe('good');
  });
});
