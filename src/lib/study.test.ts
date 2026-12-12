import { describe, expect, it } from 'vitest';
import { importPgn } from './repertoire';
import { buildTree } from './tree';
import { buildPlan as buildPlanRaw, continueLine, counts, firstNew, nextTarget, reachOf, reviewAhead, type PlanOptions } from './study';
import { cardKey, grade, isDue, isNew, previewed, type CardRow } from './srs';
import type { Tree } from './tree';

// Los tests escriben las tarjetas por posición (como si cada posición tuviera
// una sola jugada tuya); aquí se pasan a tarjetas por jugada.
function keyed(tree: Tree, cards: Map<string, CardRow>) {
  const out = new Map<string, CardRow>();
  for (const [epd, card] of cards) {
    const n = [...tree.byId.values()].find((x) => x.epd === epd && x.transposedTo === undefined);
    const own = n?.children.filter((c) => c.move!.ours) ?? [];
    if (!own.length) { out.set(epd, card); continue; }
    for (const c of own) out.set(cardKey(epd, c.move!.to), { ...card, to: c.move!.to });
  }
  return out;
}
const buildPlan = (tree: Tree, cards: Map<string, CardRow>, opts: PlanOptions) => buildPlanRaw(tree, keyed(tree, cards), opts);

const pgn = '1. e4 c5 (1... e5 2. Nf3 Nc6 3. Bb5) 2. d4 cxd4 3. c3 dxc3 4. Nxc3 Nc6 5. Nf3 d6 6. Bc4 *';
const setup = () => {
  const rep = importPgn(pgn, 'white').repertoire!;
  return { rep, tree: buildTree(rep) };
};
const now = new Date('2026-11-18T12:00:00Z');

describe('plan de repaso', () => {
  it('ordena por líneas y respeta la profundidad', () => {
    const { tree } = setup();
    const plan = buildPlan(tree, new Map(), { maxDepth: 3, now });
    // Posiciones con jugada blanca hasta la jugada 3: raíz, tras 1...c5, tras 2...cxd4, tras 1...e5, tras 2...Nc6
    expect(plan.order.map((o) => o.node.children.find((c) => c.move!.ours)!.move!.san)).toEqual(['e4', 'd4', 'c3', 'Nf3', 'Bb5']);
    expect(counts(plan)).toEqual({ due: 0, learned: 0, learning: 0, unseen: 5 });
  });

  it('primero lo que toca hoy, luego lo nuevo; la línea sigue hacia lo pendiente', () => {
    const { tree } = setup();
    const cards = new Map<string, CardRow>();
    const root = tree.root;
    // La raíz ya aprendida y para dentro de mucho; la posición tras 1...c5 vence hoy.
    const learned = (epd: string, at: Date) => grade(grade(undefined, epd, true, at), epd, true, new Date(at.getTime() + 11 * 60e3));
    cards.set(root.epd, learned(root.epd, new Date('2026-11-17T08:00:00Z')));
    const afterC5 = tree.byId.get('e2e4 c7c5')!;
    const old = learned(afterC5.epd, new Date('2026-10-01T08:00:00Z'));
    cards.set(afterC5.epd, { ...old, fsrs: { ...old.fsrs!, due: new Date('2026-11-18T00:00:00Z') } });

    const plan = buildPlan(tree, cards, { maxDepth: 8, now });
    expect(plan.statusOf.get('')).toBe('later');
    expect(nextTarget(plan)!.id).toBe('e2e4 c7c5');
    // Desde 1.e4 el rival "elige" la rama con algo pendiente: c5 (la primera).
    expect(continueLine(tree, plan, tree.byId.get('e2e4')!)!.move!.san).toBe('c5');
  });

  it('sin nada para hoy, adelanta la que antes toque; refuerza las no aprendidas', () => {
    const { tree } = setup();
    const cards = new Map<string, CardRow>();
    const t0 = new Date('2026-11-01T08:00:00Z');
    const plan0 = buildPlan(tree, new Map(), { maxDepth: 2, now });
    for (const { node } of plan0.order) cards.set(node.epd, { ...grade(undefined, node.epd, true, t0), successes: 3 });
    // La raíz aprendida (próximo repaso a 10 días): ya no se refuerza.
    const r = cards.get(tree.root.epd)!;
    cards.set(tree.root.epd, { ...r, fsrs: { ...r.fsrs!, state: 2, scheduled_days: 10 } });
    const plan = buildPlan(tree, cards, { maxDepth: 2, now: new Date(t0.getTime() + 20 * 3600e3) });
    expect(nextTarget(plan)).toBeUndefined();
    expect(reviewAhead(plan)).toBeDefined();
    expect(plan.weak.has('')).toBe(false);
    expect(plan.weak.has('e2e4 c7c5')).toBe(true);
  });

  it('las 3 primeras veces siempre a mano; después, como mucho cada 12 horas', () => {
    const { tree } = setup();
    const t0 = new Date('2026-11-18T10:00:00Z');
    const one = grade(undefined, tree.root.epd, true, t0);
    expect(buildPlan(tree, new Map([[tree.root.epd, one]]), { maxDepth: 8, now: new Date('2026-11-18T10:05:00Z') }).weak.has('')).toBe(true);
    const ok = { ...one, successes: 3, streak: 3 };
    const later = new Date('2026-11-18T11:00:00Z');
    expect(buildPlan(tree, new Map([[tree.root.epd, ok]]), { maxDepth: 8, now: later }).weak.has('')).toBe(false);
    const bad = grade(ok, tree.root.epd, false, later);
    const fixed = { ...bad, successes: 3, fsrs: { ...bad.fsrs!, due: new Date('2026-11-20T00:00:00Z') } };
    expect(buildPlan(tree, new Map([[tree.root.epd, fixed]]), { maxDepth: 8, now: new Date('2026-11-18T11:30:00Z') }).weak.has('')).toBe(true);
    // Al día siguiente, sin aprender aún, se vuelve a pedir.
    expect(buildPlan(tree, new Map([[tree.root.epd, ok]]), { maxDepth: 8, now: new Date('2026-11-19T09:00:00Z') }).weak.has('')).toBe(true);
  });

  it('entrenar una rama: solo las posiciones de debajo, profundidad desde su inicio', () => {
    const { tree } = setup();
    // Rama tras 1.e4 c5 (blancas juegan la jugada 2): con X = 2 llega hasta la jugada 3.
    const plan = buildPlan(tree, new Map(), { maxDepth: 2, now, branch: 'e2e4 c7c5' });
    expect(plan.order.map((o) => o.node.children.find((c) => c.move!.ours)!.move!.san)).toEqual(['e4', 'd4', 'c3']);
    expect(nextTarget(plan)!.id).toBe('');
  });

  it('entrenar una rama: el camino previo no aprendido también se estudia, pero ya aprendido no', () => {
    const { tree } = setup();
    const opts = { maxDepth: 2, now, branch: 'e2e4 c7c5' };
    const sans = (p: ReturnType<typeof buildPlan>) => p.order.map((o) => o.node.children.find((c) => c.move!.ours)!.move!.san);
    // Sin tarjetas: el camino (1.e4) va antes que la rama.
    expect(sans(buildPlan(tree, new Map(), opts))).toEqual(['e4', 'd4', 'c3']);
    // Con 1.e4 ya vista, el camino ya no cuenta como nuevo; la rama sí.
    const seen = new Map<string, CardRow>([[tree.root.epd, grade(undefined, tree.root.epd, true, now)]]);
    const plan = buildPlan(tree, seen, { ...opts, only: 'new' });
    expect(plan.statusOf.get('')).not.toBe('new');
    expect(plan.statusOf.get('e2e4 c7c5')).toBe('new');
  });

  it('una rama sigue a través de una transposición', () => {
    // 1.e4 e6 2.d4 d5 y, en otra rama, 1.d4 d5 2.e4 e6 (misma posición): lo de
    // después (3.Nc3 Nf6 4.Bg5) se despliega en la primera.
    const rep = importPgn('1. e4 (1. d4 d5 2. e4 e6) 1... e6 2. d4 d5 3. Nc3 Nf6 4. Bg5 *', 'white').repertoire!;
    const tree = buildTree(rep);
    const branch = 'd2d4 d7d5';
    const plan = buildPlan(tree, new Map(), { maxDepth: 8, now, branch });
    const sans = plan.order.map((o) => o.node.children.find((c) => c.move!.ours)!.move!.san);
    expect(sans).toEqual(['e4', 'e4', 'Nc3', 'Bg5']);
    // El camino hasta la rama (raíz) entra en el plan, pero solo con la jugada que lleva a ella (1.d4).
    expect(plan.order[0].node.id).toBe('');
    expect(tree.byId.get(plan.pendingMove.get('')!)!.move!.san).toBe('d4');
    // Se llega por el camino de la rama: 1.d4 d5 2.e4 e6 3.Nc3 Nf6
    const target = plan.order.find((o) => o.node.children.some((c) => c.move!.san === 'Bg5'))!.node;
    const route = plan.routeOf.get(target.id)!.map((id) => tree.byId.get(id)!.move!.san);
    expect(route).toEqual(['d4', 'd5', 'e4', 'e6', 'Nc3', 'Nf6']);
    // Desde la transposición, la línea sigue hacia lo pendiente.
    const t = tree.byId.get('d2d4 d7d5 e2e4 e7e6')!;
    expect(continueLine(tree, plan, t)!.move!.san).toBe('Nc3');
  });

  it('repertorio de negras: la primera tarjeta es tras la jugada blanca', () => {
    const rep = importPgn('1. e4 c6 (1. d4 d5) 2. d4 d5 *', 'black').repertoire!;
    const tree = buildTree(rep);
    const plan = buildPlan(tree, new Map(), { maxDepth: 8, now });
    expect(nextTarget(plan)!.id).toBe('e2e4');
    expect(continueLine(tree, plan, tree.root)!.move!.san).toBe('e4');
  });

  it('vista con la flecha: no se puntúa, se guarda y vuelve a los 10 minutos', () => {
    const v = previewed('x', now);
    expect(v.successes).toBe(0);
    expect(v.seen).toBe(now.toISOString());
    expect(isNew(v)).toBe(false);
    expect(isDue(v, now)).toBe(false);
    expect(isDue(v, new Date(now.getTime() + 11 * 60e3))).toBe(true);
    expect(grade(v, 'x', true, new Date(now.getTime() + 60e3)).successes).toBe(1);
  });

  it('vista y luego fallada: vuelve a salir con flecha; vista otra vez, sin flecha', () => {
    const later = (min: number) => new Date(now.getTime() + min * 60e3);
    const failed = grade(previewed('x', now), 'x', false, later(1));
    expect(isNew(failed)).toBe(true);
    const again = previewed('x', later(2), failed);
    expect(again.fsrs).toEqual(failed.fsrs); // el historial del algoritmo se conserva
    expect(again.failures).toBe(1);
    expect(isNew(again)).toBe(false);
    expect(isDue(again, later(13))).toBe(true);
  });

  it('acierto y fallo', () => {
    const a = grade(undefined, 'x', true, now);
    expect(a.successes).toBe(1);
    expect(a.streak).toBe(1);
    const b = grade(a, 'x', false, new Date(now.getTime() + 20 * 60e3));
    expect(b.failures).toBe(1);
    expect(b.streak).toBe(0);
    // Tras fallar vuelve en minutos, no en días.
    expect(new Date(b.due!).getTime() - now.getTime()).toBeLessThan(60 * 60e3);
  });

  it('practicar solo lo que toca: lo nuevo no se pide ni alarga la línea', () => {
    const { tree } = setup();
    const afterC5 = tree.byId.get('e2e4 c7c5')!;
    const cards = new Map<string, CardRow>([[afterC5.epd, previewed(afterC5.epd, new Date('2026-11-17T08:00:00Z'))]]);
    const plan = buildPlan(tree, cards, { maxDepth: 8, now, only: 'due' });
    expect(nextTarget(plan)!.id).toBe('e2e4 c7c5');
    expect(plan.order.filter((o) => o.status !== 'later').map((o) => o.node.id)).toEqual(['e2e4 c7c5']);
    // Las nuevas no se piden a mano por el camino.
    expect(plan.weak.has('')).toBe(false);
    // Tras la que toca no queda nada pendiente: la línea acaba ahí.
    expect(continueLine(tree, plan, tree.byId.get('e2e4 c7c5 d2d4')!)).toBeUndefined();
  });

  it('aprender nuevas: lo que toca hoy no cuenta como objetivo', () => {
    const { tree } = setup();
    const cards = new Map<string, CardRow>([[tree.root.epd, previewed(tree.root.epd, new Date('2026-11-17T08:00:00Z'))]]);
    const plan = buildPlan(tree, cards, { maxDepth: 8, now, only: 'new' });
    expect(plan.statusOf.get('')).toBe('later');
    expect(nextTarget(plan)!.id).toBe('e2e4 c7c5');
  });
});

describe('posiciones nunca acertadas', () => {
  it('una posición con solo fallos (p. ej. de una partida) se enseña con flecha', () => {
    const failed = grade(undefined, 'x', false, now);
    expect(isNew(failed)).toBe(true);
    expect(isNew(grade(failed, 'x', true, now))).toBe(false);
  });
  it('al verla con la flecha se conservan los fallos', () => {
    const seen = previewed('x', now, grade(undefined, 'x', false, now));
    expect(seen.failures).toBe(1);
    expect(isNew(seen)).toBe(false); // en la sesión, toca probarla sin flecha
  });
  it('entre las nuevas, primero las ya falladas', () => {
    const { tree } = setup();
    // Una posición tuya en mitad del árbol, fallada en una partida: va antes que las nuevas de arriba.
    const before = [...tree.byId.values()].find((n) => n.move?.san === 'Nc6' && n.ply === 8)!;
    const cards = new Map<string, CardRow>([[before.epd, grade(undefined, before.epd, false, now)]]);
    const target = nextTarget(buildPlan(tree, cards, { maxDepth: 40, now }));
    expect(target?.epd).toBe(before.epd);
  });
});

describe('ritmo de las jugadas automáticas', () => {
  it('cuanto más lejos, más rápido; las últimas a ritmo normal', async () => {
    const { stepDelay, STEP_NORMAL_MS, STEP_FAST_MS } = await import('./study');
    expect(stepDelay(0)).toBe(STEP_NORMAL_MS);
    expect(stepDelay(3)).toBe(STEP_NORMAL_MS);
    expect(stepDelay(5)).toBeLessThan(STEP_NORMAL_MS);
    expect(stepDelay(5)).toBeGreaterThan(stepDelay(8));
    expect(stepDelay(30)).toBe(STEP_FAST_MS);
  });
});

describe('profundidad', () => {
  it('0 = hasta el final de cada línea', async () => {
    const { branchMaxDepth } = await import('./study');
    const { tree } = setup();
    expect(branchMaxDepth(tree, undefined, 0)).toBe(Infinity);
    const deep = buildPlan(tree, new Map(), { maxDepth: 0, now });
    const shallow = buildPlan(tree, new Map(), { maxDepth: 1, now });
    expect(deep.order.length).toBeGreaterThan(shallow.order.length);
  });
});

describe('lo aprendido va por jugada, común a todos los repertorios', () => {
  const at = new Date('2026-11-10T08:00:00Z');
  const learned = (epd: string, to: string) => {
    let c = grade(undefined, epd, true, at, to);
    for (const d of [1, 3, 7]) c = grade(c, epd, true, new Date(at.getTime() + d * 864e5), to);
    return c;
  };
  it('la Española y la Escocesa comparten 1.e4 y 2.Nf3; cada una lleva su tercera jugada', () => {
    const espanola = buildTree(importPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 *', 'white').repertoire!);
    const escocesa = buildTree(importPgn('1. e4 e5 2. Nf3 Nc6 3. d4 *', 'white').repertoire!);
    const cards = new Map<string, CardRow>();
    // Todo lo de la Española, aprendido.
    for (const n of espanola.byId.values()) for (const c of n.children) if (c.move!.ours) cards.set(cardKey(n.epd, c.move!.to), learned(n.epd, c.move!.to));
    const plan = buildPlanRaw(escocesa, cards, { maxDepth: 8, now });
    const own = (san: string) => [...escocesa.byId.values()].find((n) => n.move?.san === san)!.id;
    expect(plan.moveInfo.get(own('e4'))!.status).toBe('later');
    expect(plan.moveInfo.get(own('Nf3'))!.status).toBe('later');
    expect(plan.moveInfo.get(own('d4'))!.status).toBe('new');
    expect(counts(plan)).toMatchObject({ unseen: 1 });
  });
  it('dos jugadas tuyas en la misma posición: cada una con su progreso; toca la nueva', () => {
    const tree = buildTree(importPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 (3. d4) *', 'white').repertoire!);
    const pos = tree.byId.get('e2e4 e7e5 g1f3 b8c6')!;
    const bb5 = pos.children.find((c) => c.move!.san === 'Bb5')!;
    const d4 = pos.children.find((c) => c.move!.san === 'd4')!;
    const cards = new Map<string, CardRow>();
    for (const n of tree.byId.values()) for (const c of n.children) if (c.move!.ours && c !== d4) cards.set(cardKey(n.epd, c.move!.to), learned(n.epd, c.move!.to));
    const plan = buildPlanRaw(tree, cards, { maxDepth: 8, now });
    expect(plan.moveInfo.get(bb5.id)!.status).toBe('later');
    expect(plan.moveInfo.get(d4.id)!.status).toBe('new');
    expect(plan.statusOf.get(pos.id)).toBe('new');
    expect(plan.pendingMove.get(pos.id)).toBe(d4.id);
    expect(nextTarget(plan)!.id).toBe(pos.id);
    // Contadores por jugada: 4 tuyas (e4, Nf3, Bb5, d4), 3 sabidas y 1 sin ver.
    const c = counts(plan);
    expect(c.unseen).toBe(1);
    expect(c.learned + c.learning).toBe(3);
  });
});

describe('orden por frecuencia (datos de Lichess)', () => {
  // Tras 1.e4, los rivales juegan 1...e5 el 60 % y 1...c5 el 40 %; en el libro, c5 va primero.
  const lichess = (tree: Tree) => {
    const afterE4 = tree.byId.get('e2e4')!.epd;
    return reachOf(tree, (epd) => (epd === afterE4 ? { total: 100, moves: [{ uci: 'e7e5', san: 'e5', n: 60 }, { uci: 'c7c5', san: 'c5', n: 40 }] } : undefined));
  };
  const known = (tree: Tree) => new Map<string, CardRow>([[tree.root.epd, grade(undefined, tree.root.epd, true, now)]]);

  it('la frecuencia es el producto de las jugadas del rival; sin datos, se hereda', () => {
    const { tree } = setup();
    const reach = lichess(tree);
    expect(reach.get('e2e4')).toBe(1);
    expect(reach.get('e2e4 e7e5')).toBeCloseTo(0.6);
    expect(reach.get('e2e4 c7c5 d2d4 c5d4')).toBeCloseTo(0.4);
  });

  it('se cuenta sobre las partidas que llegan al repertorio (el tronco vale 1)', () => {
    // Siciliana: 1.e4 (50 %) c5 2.Nf3 (60 %) y ahí se abre: 2...d6 o 2...Nc6. La frecuencia es sobre las partidas tras 2.Nf3.
    const rep = importPgn('1. e4 c5 2. Nf3 d6 (2... Nc6 3. d4) 3. d4 *', 'black').repertoire!;
    const tree = buildTree(rep);
    const after = (id: string) => tree.byId.get(id)!.epd;
    const data = new Map([
      [tree.root.epd, { total: 100, moves: [{ uci: 'e2e4', san: 'e4', n: 50 }, { uci: 'd2d4', san: 'd4', n: 50 }] }],
      [after('e2e4 c7c5'), { total: 100, moves: [{ uci: 'g1f3', san: 'Nf3', n: 60 }, { uci: 'b1c3', san: 'Nc3', n: 40 }] }],
      [after('e2e4 c7c5 g1f3 d7d6'), { total: 100, moves: [{ uci: 'd2d4', san: 'd4', n: 70 }, { uci: 'f1b5', san: 'Bb5', n: 30 }] }],
    ]);
    const reach = reachOf(tree, (epd) => data.get(epd));
    expect(reach.get('e2e4 c7c5 g1f3')).toBe(1);
    expect(reach.get('e2e4 c7c5 g1f3 d7d6 d2d4')).toBeCloseTo(0.7);
    expect(reach.get('e2e4')).toBe(1); // antes del tronco, tope 1
  });

  it('lo nuevo empieza por la línea más frecuente y sigue por la respuesta más habitual', () => {
    const { tree } = setup();
    const reach = lichess(tree);
    const book = buildPlan(tree, known(tree), { maxDepth: 0, now, reach });
    expect(firstNew(book)!.id).toBe('e2e4 c7c5');
    const freq = buildPlan(tree, known(tree), { maxDepth: 0, now, reach, byFrequency: true });
    expect(firstNew(freq)!.id).toBe('e2e4 e7e5');
    expect(continueLine(tree, freq, tree.byId.get('e2e4')!)!.move!.san).toBe('e5');
  });

  it('con un mínimo, lo poco frecuente no entra; entrenando una rama, sí', () => {
    const { tree } = setup();
    const reach = lichess(tree);
    const plan = buildPlan(tree, known(tree), { maxDepth: 0, now, reach, minShare: 0.5 });
    expect(plan.order.some((o) => o.node.id.startsWith('e2e4 c7c5'))).toBe(false);
    expect(plan.order.some((o) => o.node.id.startsWith('e2e4 e7e5'))).toBe(true);
    const branch = buildPlan(tree, known(tree), { maxDepth: 0, now, reach, minShare: 0.5, branch: 'e2e4 c7c5' });
    expect(branch.order.length).toBeGreaterThan(0);
  });

  it('entrenando una rama, el mínimo se cuenta sobre la rama, no sobre el repertorio', () => {
    const rep = importPgn('1. e4 c5 (1... e5 2. Nf3) 2. d4 cxd4 3. c3 d5 (3... dxc3 4. Nxc3) 4. exd5 *', 'white').repertoire!;
    const tree = buildTree(rep);
    const epd = (id: string) => tree.byId.get(id)!.epd;
    const data = new Map([
      [epd('e2e4'), { total: 100, moves: [{ uci: 'e7e5', san: 'e5', n: 60 }, { uci: 'c7c5', san: 'c5', n: 40 }] }],
      [epd('e2e4 c7c5 d2d4 c5d4 c2c3'), { total: 100, moves: [{ uci: 'd4c3', san: 'dxc3', n: 90 }, { uci: 'd7d5', san: 'd5', n: 10 }] }],
    ]);
    const reach = reachOf(tree, (e) => data.get(e));
    const common = 'e2e4 c7c5 d2d4 c5d4 c2c3 d4c3';
    const rare = 'e2e4 c7c5 d2d4 c5d4 c2c3 d7d5';
    const ids = (p: ReturnType<typeof buildPlan>) => p.order.map((o) => o.node.id);
    // Sobre el repertorio: dxc3 es el 36 % (< 50 %), no entra.
    expect(ids(buildPlan(tree, new Map(), { maxDepth: 0, now, reach, minShare: 0.5 }))).not.toContain(common);
    // Sobre la rama (que vale 40 %): dxc3 es el 90 % y entra; d5 es el 10 % y no.
    const branch = ids(buildPlan(tree, new Map(), { maxDepth: 0, now, reach, minShare: 0.5, branch: 'e2e4 c7c5' }));
    expect(branch).toContain(common);
    expect(branch).not.toContain(rare);
    // Con un mínimo bajo, entra todo lo de la rama.
    expect(ids(buildPlan(tree, new Map(), { maxDepth: 0, now, reach, minShare: 0.05, branch: 'e2e4 c7c5' }))).toContain(rare);
  });
});
