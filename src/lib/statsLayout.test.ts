import { describe, expect, it } from 'vitest';
import { MAX_EXIT_ROUNDS, SKELETON_PX, TAB_SECTIONS, shouldContinueExits, shouldRefreshExits, statsPlan, type PlanInput } from './statsLayout';

const base: PlanInput = { tab: 'partidas', games: null, prog: false, openings: false, study: false, failed: {} };
const plan = (i: Partial<PlanInput>) => statsPlan({ ...base, ...i });
const state = (i: Partial<PlanInput>) => Object.fromEntries(plan(i).map((p) => [p.id, p.state]));

describe('estadísticas: secciones fijas mientras carga', () => {
  it('cada pestaña tiene siempre las mismas secciones y en el mismo orden, cargue lo que cargue', () => {
    expect(TAB_SECTIONS.partidas).toEqual(['comoTeVa', 'evolucion', 'tarjetas', 'importantes', 'todas', 'porApertura']);
    expect(TAB_SECTIONS.estudio).toEqual(['progreso', 'repasos', 'dificiles']);
    for (const tab of ['partidas', 'estudio'] as const) {
      for (const i of [base, { games: 5 }, { study: true }, { games: 0, study: true }, { failed: { resumen: true } }]) {
        expect(plan({ ...i, tab }).map((p) => p.id)).toEqual(TAB_SECTIONS[tab]);
      }
    }
  });

  it('desde el primer pintado todas las secciones existen, con esqueleto', () => {
    for (const tab of ['partidas', 'estudio'] as const) expect(Object.values(state({ tab })).every((s) => s === 'skeleton')).toBe(true);
  });

  it('Partidas: cada sección pasa a contenido cuando llega lo suyo', () => {
    expect(state({ games: 40 })).toMatchObject({ comoTeVa: 'content', todas: 'content', evolucion: 'skeleton', tarjetas: 'skeleton', importantes: 'skeleton', porApertura: 'skeleton' });
    expect(state({ games: 40, prog: true, openings: true, reps: true })).toEqual(Object.fromEntries(TAB_SECTIONS.partidas.map((id) => [id, 'content'])));
  });

  it('Partidas: las tarjetas ocupan su sitio en cuanto se conocen los repertorios, y no hay dentro de un repertorio ni sin repertorios', () => {
    expect(state({ games: 40, reps: true }).tarjetas).toBe('content');
    expect(state({ games: 40 }).tarjetas).toBe('skeleton');
    expect(state({ games: 40, reps: true, noCards: true }).tarjetas).toBe('none');
  });

  it('Partidas: sin partidas no se enseña nada (el aviso lo pone la pantalla)', () => {
    expect(Object.values(state({ games: 0 })).every((s) => s === 'none')).toBe(true);
  });

  it('Estudio: solo depende del estudio, no de las partidas', () => {
    expect(state({ tab: 'estudio', study: true })).toEqual({ progreso: 'content', repasos: 'content', dificiles: 'content' });
    expect(state({ tab: 'estudio', games: 0, study: true }).dificiles).toBe('content');
  });

  it('con error no quedan esqueletos girando en las secciones de esa petición', () => {
    const r = state({ failed: { resumen: true } });
    expect(Object.values(r).every((s) => s === 'none')).toBe(true);
    expect(state({ games: 3, failed: { evolucion: true } }).evolucion).toBe('content'); // título y botones, sin esqueleto
    expect(state({ tab: 'estudio', failed: { estudio: true } })).toEqual({ progreso: 'none', repasos: 'none', dificiles: 'none' });
  });

  it('cada esqueleto reserva un alto: 10 filas con tablero de unos 76 px', () => {
    expect(SKELETON_PX.boardTable.wide).toBe(30 + 10 * 76);
    for (const [kind, h] of Object.entries(SKELETON_PX)) {
      // Suelo de cordura: el bloque más bajo (las tres cifras, 88 px) ya reserva su sitio.
      expect(h.wide).toBeGreaterThan(80 - 1);
      // En el móvil se apilan las tarjetas y las filas; el gráfico, en cambio, se encoge con el ancho.
      if (kind !== 'evolucion') expect(h.narrow).toBeGreaterThanOrEqual(h.wide);
    }
  });
});

describe('estadísticas: refresco de las salidas guardadas del libro', () => {
  it('refresca si están desfasadas y aún no se ha intentado en esta tanda', () => {
    expect(shouldRefreshExits(true, null, 0)).toBe(true);
    expect(shouldRefreshExits(true, 0, 1)).toBe(true); // cambió fill.reloads: otra tanda
  });
  it('no entra en bucle: si sigue desfasada tras intentarlo en esta tanda, no vuelve a refrescar', () => {
    expect(shouldRefreshExits(true, 0, 0)).toBe(false);
    expect(shouldRefreshExits(true, 3, 3)).toBe(false);
  });
  it('no refresca si están al día o si el servidor no informa (sin la migración)', () => {
    expect(shouldRefreshExits(false, null, 0)).toBe(false);
    expect(shouldRefreshExits(undefined, null, 0)).toBe(false);
  });
});

describe('shouldContinueExits', () => {
  it('sigue mientras queden partidas y para cuando no quedan', () => {
    expect(shouldContinueExits({ remaining: 3, restart: false }, 1)).toBe(true);
    expect(shouldContinueExits({ remaining: 0, restart: false }, 4)).toBe(false);
  });
  it('si el libro cambió durante la tanda, sigue aunque no queden partidas', () => {
    expect(shouldContinueExits({ remaining: 0, restart: true }, 1)).toBe(true);
  });
  it('para en el tope de vueltas aunque queden partidas', () => {
    expect(shouldContinueExits({ remaining: 9, restart: false }, MAX_EXIT_ROUNDS - 1)).toBe(true);
    expect(shouldContinueExits({ remaining: 9, restart: true }, MAX_EXIT_ROUNDS)).toBe(false);
  });
});
