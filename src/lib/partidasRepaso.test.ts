import { beforeEach, describe, expect, it, vi } from 'vitest';
import { gamePositions } from './games';
import { importPgn } from './repertoire';
import { cardKey, grade, type CardRow } from './srs';

const saved: { repId: string; card: CardRow; at?: Date; correct: boolean; source: string }[] = [];
vi.mock('./store', async (orig) => ({
  ...(await orig<typeof import('./store')>()),
  saveReview: vi.fn(async (repId: string, card: CardRow, r: { at?: Date; correct: boolean; source: string }) => { saved.push({ repId, card, ...r }); }),
}));
const { applyGameReview } = await import('./gamesStore');

const book = { id: 'a', name: 'A', rep: importPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O *', 'white').repertoire! };
const day = (d: number) => new Date(Date.UTC(2026, 10, d, 12));
const game = (pgn: string, played: Date, over: object = {}) => {
  const p = gamePositions(pgn);
  return { game_id: pgn, user_color: 'white' as const, speed: 'blitz', played: played.toISOString(), epds: p.epds, sans: p.sans, ...over };
};
/** Tarjetas ya estudiadas el día 1 para cada jugada tuya del libro. */
function studied() {
  const cards = new Map<string, CardRow>();
  for (const [from, moves] of book.rep.moves) for (const m of moves) if (m.ours) cards.set(cardKey(from, m.to), grade(undefined, from, true, day(1), m.to));
  return cards;
}
const FULL = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O *';

beforeEach(() => { saved.length = 0; });

describe('aplicar una partida como repaso', () => {
  it('5 jugadas de libro acertadas repasan esas 5 tarjetas con la fecha de la partida', async () => {
    const cards = studied();
    const n = await applyGameReview(game(FULL, day(10)), [book], cards, day(20));
    expect(n).toBe(5);
    expect(saved).toHaveLength(5);
    expect(saved.every((s) => s.correct && s.source === 'game' && s.at?.getTime() === day(10).getTime())).toBe(true);
    expect(saved.every((s) => new Date(s.card.fsrs!.last_review!).getTime() === day(10).getTime())).toBe(true);
  });

  it('una partida más antigua que el último repaso no cambia nada', async () => {
    const cards = studied(); // repasadas el día 1
    expect(await applyGameReview(game(FULL, day(0)), [book], cards, day(20))).toBe(0);
    expect(saved).toHaveLength(0);
  });

  it('procesadas por fecha (de más antigua a más nueva) la nueva no queda pisada por la vieja', async () => {
    const cards = studied();
    await applyGameReview(game(FULL, day(5)), [book], cards, day(20));
    saved.length = 0;
    // Una partida del día 3 llega después de la del día 5: ya hay un repaso más reciente.
    expect(await applyGameReview(game(FULL + ' ', day(3)), [book], cards, day(20))).toBe(0);
  });

  it('las tarjetas nunca estudiadas no se repasan', async () => {
    expect(await applyGameReview(game(FULL, day(10)), [book], new Map(), day(20))).toBe(0);
    expect(saved).toHaveLength(0);
  });

  it('un fallo solo adelanta el plazo: sin Again ni fallos de estudio', async () => {
    const cards = studied();
    const k = cardKey(book.rep.root, [...book.rep.moves.get(book.rep.root)!][0].to);
    const before = cards.get(k)!;
    const n = await applyGameReview(game('1. d4 d5 *', day(10)), [book], cards, day(20));
    expect(n).toBe(1);
    const s = saved[0];
    expect(s.correct).toBe(false);
    expect(s.card.failures).toBe(before.failures);
    expect(s.card.fsrs!.stability).toBe(before.fsrs!.stability);
    expect(new Date(s.card.due!).getTime()).toBeLessThanOrEqual(day(20).getTime());
  });

  it('en bullet el fallo no cuenta', async () => {
    expect(await applyGameReview(game('1. d4 d5 *', day(10), { speed: 'bullet' }), [book], studied(), day(20))).toBe(0);
  });

  it('sin fecha de partida no se hace nada', async () => {
    expect(await applyGameReview(game(FULL, day(10), { played: null }), [book], studied(), day(20))).toBe(0);
  });
});
