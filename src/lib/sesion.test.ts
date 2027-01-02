import { describe, expect, it } from 'vitest';
import { normSession, planToday, sessionKinds, sessionQueue, type SessionItem } from './sesion';
import { buildPlan } from './study';
import { buildTree } from './tree';
import { importPgn } from './repertoire';
import sql from '../../supabase/migrations/20261340000000_evolucion_estudio_e_inicio.sql?raw';

const item = (epd: string, kind: SessionItem['kind'] = 'pending', reps = ['a']): SessionItem => ({ epd, kind, reps });
const many = (n: number) => Array.from({ length: n }, (_, i) => item(`p${i}`));

describe('la tarjeta de hoy', () => {
  it('resta lo ya hecho de 20', () => {
    expect(planToday({ done: 0, items: many(20) }).items).toHaveLength(20);
    expect(planToday({ done: 13, items: many(20) }).items).toHaveLength(7);
    expect(planToday({ done: 0, items: many(6) })).toMatchObject({ state: 'go' });
    expect(planToday({ done: 0, items: many(6) }).items).toHaveLength(6);
  });
  it('con 20 hechas es "hecho" y ofrece otra tanda; sin nada, al día', () => {
    expect(planToday({ done: 24, items: many(9) })).toMatchObject({ state: 'done' });
    expect(planToday({ done: 24, items: many(9) }).items).toHaveLength(9);
    expect(planToday({ done: 24, items: [] }).state).toBe('upToDate');
  });
  it('cuenta por tipo, sin los vacíos', () => {
    expect(sessionKinds([item('1', 'pending'), item('2', 'fail'), item('3', 'pending')])).toEqual([['fail', 1], ['pending', 2]]);
  });
  it('lo que llega mal del servidor no rompe nada', () => {
    expect(normSession(null)).toEqual({ done: 0, hasLeaks: false, items: [], urgent: [] });
  });
});

describe('reparto por repertorio', () => {
  const names = new Map([['a', 'A'], ['b', 'B']]);
  it('primero el de la más prioritaria; una compartida, una sola vez y en uno ya abierto', () => {
    const q = sessionQueue([item('1', 'fail', ['b']), item('2', 'pending', ['a']), item('3', 'pending', ['a', 'b']), item('1', 'pending', ['a'])], names);
    expect(q).toEqual([{ id: 'b', name: 'B', ask: ['1'] }, { id: 'a', name: 'A', ask: ['2', '3'] }]);
    expect(sessionQueue([item('1', 'fail', ['b']), item('3', 'pending', ['a', 'b'])], names)).toEqual([{ id: 'b', name: 'B', ask: ['1', '3'] }]);
  });
  it('un repertorio que no está en el dispositivo se salta', () => {
    expect(sessionQueue([item('1', 'pending', ['z'])], names)).toEqual([]);
  });
});

describe('plan de estudio con lista', () => {
  const tree = buildTree(importPgn('1. e4 *', 'white').repertoire!);

  it('solo se pide lo de la lista, aunque no toque y sin tarjeta', () => {
    const opts = { maxDepth: 0, now: new Date(), only: 'due' as const };
    expect(buildPlan(tree, new Map(), { ...opts, list: new Set([tree.root.epd]) }).order.map((o) => o.status)).toEqual(['due']);
    const out = buildPlan(tree, new Map(), { ...opts, list: new Set<string>() });
    expect(out.order.map((o) => o.status)).toEqual(['later']);
    expect(out.weak.size).toBe(0);
  });
});

describe('migración de evolución, Estudio e Inicio', () => {
  const code = sql.replace(/^--.*$/gm, '');
  it('solo añade, con los permisos de quien llama', () => {
    expect(code).not.toMatch(/\bdrop\b|\bdelete from\b|\btruncate\b|\balter\b|security definer/i);
    expect(code.match(/^security invoker$/gm)?.length).toBe(4);
    expect(code.match(/revoke execute on function .* from public, anon;/g)?.length).toBe(4);
  });
});
