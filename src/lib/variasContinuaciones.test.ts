// Posiciones con dos jugadas tuyas válidas: vale cualquiera, y acertar una aplaza la otra.
import { describe, expect, it, vi } from 'vitest';
import { gamePositions } from './games';
import { importPgn } from './repertoire';
import { cardKey, grade, isDue, previewed, type CardRow } from './srs';
import { buildPlan, postponedOthers } from './study';
import { buildTree } from './tree';

const saved: { card: CardRow; correct: boolean; log?: boolean }[] = [];
vi.mock('./store', async (orig) => ({
  ...(await orig<typeof import('./store')>()),
  saveReview: vi.fn(async (_rep: string, card: CardRow, r: { correct: boolean; log?: boolean }) => { saved.push({ card, ...r }); }),
}));
const { applyGameReview } = await import('./gamesStore');

// Tras 1. e4 e5 valen 2. Nf3 y 2. Bc4.
const rep = importPgn('1. e4 e5 2. Nf3 (2. Bc4 Nc6) 2... Nc6 *', 'white').repertoire!;
const tree = buildTree(rep);
const pos = [...tree.byId.values()].find((n) => n.children.filter((c) => c.move!.ours).length === 2)!;
const [nf3, bc4] = pos.children;
const day = (d: number) => new Date(Date.UTC(2026, 10, d, 12));
const key = (move: typeof nf3) => cardKey(pos.epd, move.move!.to);
const studied = () => new Map([nf3, bc4].map((m) => [key(m), grade(undefined, pos.epd, true, day(1), m.move!.to)]));
const plan = (cards: Map<string, CardRow>, now: Date, branch?: string) => buildPlan(tree, cards, { maxDepth: 0, now, branch });

/** Como en Estudio: acertar `move` el día `d`. */
function hit(cards: Map<string, CardRow>, move: typeof nf3, d: number, branch?: string) {
  const row = grade(cards.get(key(move)), pos.epd, true, day(d), move.move!.to);
  cards.set(key(move), row);
  const others = postponedOthers(plan(cards, day(d), branch), pos, move, cards, row.due!);
  for (const c of others) cards.set(cardKey(c.epd, c.to), c);
  return { row, others };
}

describe('dos continuaciones válidas', () => {
  it('acertar una aplaza la otra, sin sumarle aciertos ni racha', () => {
    const cards = studied();
    const before = cards.get(key(bc4))!;
    const { row, others } = hit(cards, nf3, 10);
    expect(others).toHaveLength(1);
    const after = cards.get(key(bc4))!;
    expect(after.due).toBe(row.due);
    expect([after.successes, after.failures, after.streak]).toEqual([before.successes, before.failures, before.streak]);
    expect(after.fsrs!.last_review).toEqual(before.fsrs!.last_review);
    expect(plan(cards, day(10)).statusOf.get(pos.id)).toBe('later');
    expect(isDue(after, day(10))).toBe(false);
  });

  it('también aplaza una vista con la flecha y aún sin acertar', () => {
    const cards = studied();
    cards.set(key(bc4), previewed(pos.epd, day(2), undefined, bc4.move!.to));
    const { row } = hit(cards, nf3, 10);
    expect(cards.get(key(bc4))!.due).toBe(row.due);
    expect(plan(cards, day(10)).weak.has(pos.id)).toBe(true); // Nf3 aún se afianza
    expect(plan(cards, day(10)).pendingMove.get(pos.id)).toBe(nf3.id); // pero la otra ya no se pide
  });

  it('una nueva sigue nueva y una que toca más tarde no se adelanta', () => {
    const cards = studied();
    cards.delete(key(bc4));
    expect(hit(cards, nf3, 10).others).toEqual([]);
    const late = studied();
    late.set(key(bc4), { ...late.get(key(bc4))!, fsrs: { ...late.get(key(bc4))!.fsrs!, due: day(300) }, due: day(300).toISOString() });
    expect(hit(late, nf3, 10).others).toEqual([]);
  });

  it('entrenando una línea concreta, una no cuenta por la otra', () => {
    const cards = studied();
    const before = cards.get(key(bc4));
    // La rama empieza más abajo, tras 2. Bc4: en esta posición solo se pide Bc4.
    const line = bc4.children[0].id;
    expect(hit(cards, bc4, 10, line).others).toEqual([]);
    expect(hit(cards, nf3, 10, line).others).toEqual([]);
    expect(cards.get(key(bc4))!.fsrs!.due).not.toEqual(before!.fsrs!.due); // solo lo que le puso su propio acierto
    // Saberte Nf3 no evita que la rama te pida Bc4 a mano.
    const fresh = studied();
    fresh.set(key(nf3), grade(fresh.get(key(nf3)), pos.epd, true, day(20), nf3.move!.to));
    expect(plan(fresh, day(1), line).weak.has(pos.id)).toBe(true);
  });
});

describe('dos continuaciones en partidas', () => {
  const game = (pgn: string) => {
    const p = gamePositions(pgn);
    return { game_id: pgn, user_color: 'white' as const, speed: 'blitz', played: day(10).toISOString(), epds: p.epds, sans: p.sans };
  };
  const reps = [{ id: 'a', name: 'A', rep }];

  it('acertar una en partida aplaza la otra sin apuntarle nada en el historial', async () => {
    saved.length = 0;
    const cards = studied();
    await applyGameReview(game('1. e4 e5 2. Nf3 *'), reps, cards, day(20));
    expect(cards.get(key(bc4))!.due).toBe(cards.get(key(nf3))!.due);
    expect(cards.get(key(bc4))!.successes).toBe(1);
    expect(saved.filter((s) => s.card.to === bc4.move!.to)).toEqual([expect.objectContaining({ log: false })]);
  });

  it('un fallo no aplaza ninguna', async () => {
    const cards = studied();
    await applyGameReview(game('1. e4 e5 2. d4 *'), reps, cards, day(20));
    for (const m of [nf3, bc4]) expect(isDue(cards.get(key(m)), day(20))).toBe(true); // siguen tocando
  });
});
