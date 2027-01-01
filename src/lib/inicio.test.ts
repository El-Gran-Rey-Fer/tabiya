import { describe, expect, it } from 'vitest';
import { estadoInicial, leerEstado, pasosHechos, type DatosInicio } from './inicio';

const nada: DatosInicio = { reps: [], progress: new Map(), accounts: [], games: 0 };
const rep = { id: 'r', name: 'R', color: 'white' as const, updatedAt: '2027-01-01', moveCount: 3 };
const progreso = (studiedAt?: string) => new Map([['r', { due: 0, learned: 0, learning: 0, studiedAt }]]);

describe('primeros pasos del Inicio', () => {
  it('cuenta nueva: nada hecho', () => {
    expect(pasosHechos(nada, false)).toEqual([false, false, false, false]);
  });

  it('cada paso se marca por separado', () => {
    expect(pasosHechos({ ...nada, reps: [rep] }, false)).toEqual([true, false, false, false]);
    expect(pasosHechos({ ...nada, progress: progreso() }, false)[1]).toBe(false);
    expect(pasosHechos({ ...nada, progress: progreso('2027-01-01') }, false)[1]).toBe(true);
    expect(pasosHechos({ ...nada, accounts: [{ kind: 'name', value: 'x', synced_at: null }] }, false)[2]).toBe(false);
    expect(pasosHechos({ ...nada, accounts: [{ kind: 'lichess', value: 'x', synced_at: null }] }, false)[2]).toBe(true);
    expect(pasosHechos({ ...nada, games: 2 }, false)[2]).toBe(true);
    expect(pasosHechos(nada, true)[3]).toBe(true);
  });

  it('quien ya tiene repertorio, ha practicado y tiene partidas no ve la lista', () => {
    expect(estadoInicial(nada, 'u').cerrada).toBe(false);
    expect(estadoInicial({ ...nada, reps: [rep], progress: progreso('2027-01-01') }, 'u').cerrada).toBe(false);
    expect(estadoInicial({ reps: [rep], progress: progreso('2027-01-01'), accounts: [], games: 1 }, 'u').cerrada).toBe(true);
  });

  it('lo guardado solo vale para su usuario', () => {
    const raw = JSON.stringify({ u: 'a', cerrada: true, errores: true });
    expect(leerEstado(raw, 'a')).toEqual({ u: 'a', cerrada: true, errores: true });
    expect(leerEstado(raw, 'b')).toBeNull();
    expect(leerEstado('roto', 'a')).toBeNull();
    expect(leerEstado(null, 'a')).toBeNull();
  });
});
