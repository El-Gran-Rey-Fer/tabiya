import { describe, expect, it } from 'vitest';
import { pastillaRepaso, porcentajeRepaso } from './RepasoProgreso';

const corre = { total: 10, pending: 5, running: true };
const parado = { total: 10, pending: 5, running: false };
const alDia = { total: 10, pending: 0, running: true };

describe('porcentaje del repaso de partidas', () => {
  it('4350 de 9596 aplicadas son 45 %', () => {
    expect(porcentajeRepaso(9596, 9596 - 4350)).toBe(45);
  });
  it('sin total o sin recuento no hay porcentaje', () => {
    expect(porcentajeRepaso(null, 5)).toBeNull();
    expect(porcentajeRepaso(0, 0)).toBeNull();
    expect(porcentajeRepaso(10, null)).toBeNull();
  });
  it('mitad y final: 50 % y 100 %', () => {
    expect(porcentajeRepaso(10, 5)).toBe(50);
    expect(porcentajeRepaso(10, 0)).toBe(100);
    expect(porcentajeRepaso(10, 10)).toBe(0);
  });
  it('se mantiene entre 0 y 100', () => {
    expect(porcentajeRepaso(10, 0)).toBe(100);
    expect(porcentajeRepaso(10, 12)).toBe(0);
  });
});

describe('pastilla del menú con el progreso del repaso', () => {
  it('reprocesado en marcha sin cola: muestra el porcentaje', () => {
    expect(pastillaRepaso(true, 0, corre)).toEqual({ visible: true, enMarcha: true, pct: 50 });
  });
  it('reprocesado en marcha con cola: también muestra el porcentaje (la cola va aparte)', () => {
    expect(pastillaRepaso(true, 3, corre)).toEqual({ visible: true, enMarcha: true, pct: 50 });
  });
  it('sin reprocesado con cola: sin porcentaje, solo se ve la cola', () => {
    expect(pastillaRepaso(true, 3, parado)).toEqual({ visible: true, enMarcha: false, pct: null });
  });
  it('sin reprocesado y sin cola online: no se ve nada', () => {
    expect(pastillaRepaso(true, 0, parado).visible).toBe(false);
  });
  it('al 100 % vuelve a su comportamiento normal', () => {
    expect(pastillaRepaso(true, 0, alDia)).toEqual({ visible: false, enMarcha: false, pct: null });
  });
  it('sin conexión siempre se ve, con o sin reprocesado', () => {
    expect(pastillaRepaso(false, 0, parado)).toEqual({ visible: true, enMarcha: false, pct: null });
    expect(pastillaRepaso(false, 0, corre).enMarcha).toBe(true);
  });
});
