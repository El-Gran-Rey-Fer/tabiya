import { describe, expect, it } from 'vitest';
import { SECTION_ORDER, SKELETON_PX, statsPlan, type PlanInput } from './statsLayout';

const base: PlanInput = { games: null, prog: false, uncovered: false, openings: false, study: false, failed: {} };
const plan = (i: Partial<PlanInput>) => statsPlan({ ...base, ...i });
const state = (i: Partial<PlanInput>) => Object.fromEntries(plan(i).map((p) => [p.id, p.state]));

describe('estadísticas: secciones fijas mientras carga', () => {
  it('el orden es siempre el mismo, cargue lo que cargue', () => {
    const order = ['comoTeVa', 'evolucion', 'dondeSales', 'faltaLibro', 'acabaPrep', 'noCubres', 'porApertura', 'cuestan', 'estudio'];
    expect(SECTION_ORDER).toEqual(order);
    for (const i of [base, { games: 5 }, { study: true }, { games: 0, study: true }, { failed: { resumen: true } }]) {
      expect(plan(i).map((p) => p.id)).toEqual(order);
    }
  });

  it('desde el primer pintado todas las secciones existen, con esqueleto', () => {
    expect(Object.values(state({})).every((s) => s === 'skeleton')).toBe(true);
  });

  it('el estudio llegando antes que las partidas no empuja nada: lo de arriba ya estaba reservado', () => {
    const s = state({ study: true });
    expect(s.cuestan).toBe('content');
    expect(s.estudio).toBe('content');
    for (const id of ['comoTeVa', 'evolucion', 'dondeSales', 'faltaLibro', 'acabaPrep', 'noCubres', 'porApertura']) expect(s[id]).toBe('skeleton');
  });

  it('con partidas, cada sección pasa a contenido cuando llega lo suyo', () => {
    expect(state({ games: 40 })).toMatchObject({ comoTeVa: 'content', dondeSales: 'content', faltaLibro: 'content', acabaPrep: 'content', evolucion: 'skeleton', noCubres: 'skeleton', porApertura: 'skeleton' });
    expect(state({ games: 40, prog: true, uncovered: true, openings: true, study: true })).toEqual(
      Object.fromEntries(SECTION_ORDER.map((id) => [id, 'content'])));
  });

  it('sin partidas: solo el estudio (el aviso lo pone la pantalla)', () => {
    expect(state({ games: 0, study: true })).toMatchObject({
      comoTeVa: 'none', evolucion: 'none', dondeSales: 'none', noCubres: 'none', porApertura: 'none', cuestan: 'content', estudio: 'content',
    });
  });

  it('con error no quedan esqueletos girando en las secciones de esa petición', () => {
    const r = state({ failed: { resumen: true }, study: true });
    expect(r).toMatchObject({ comoTeVa: 'none', evolucion: 'none', dondeSales: 'none', faltaLibro: 'none', acabaPrep: 'none', noCubres: 'none', porApertura: 'none' });
    expect(state({ games: 3, failed: { evolucion: true } }).evolucion).toBe('content'); // título y botones, sin esqueleto
    expect(state({ games: 3, failed: { nocubres: true } }).noCubres).toBe('none');
    expect(state({ failed: { estudio: true } })).toMatchObject({ cuestan: 'none', estudio: 'none' });
  });

  it('cada esqueleto reserva un alto: 10 filas con tablero de unos 76 px', () => {
    expect(SKELETON_PX.boardTable.wide).toBe(30 + 10 * 76);
    for (const h of Object.values(SKELETON_PX)) {
      expect(h.wide).toBeGreaterThan(100);
      expect(h.narrow).toBeGreaterThanOrEqual(h.wide);
    }
  });
});
