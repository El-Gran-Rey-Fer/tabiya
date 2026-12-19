import { beforeEach, describe, expect, it, vi } from 'vitest';
import { gamePositions } from './games';
import { importPgn } from './repertoire';
import { cardKey, grade, isLearned, LEARNED_DAYS, type CardRow } from './srs';

const saved: { repId: string; card: CardRow; at?: Date; correct: boolean; source: string; id?: string; gameSpeed?: string | null }[] = [];
vi.mock('./store', async (orig) => ({
  ...(await orig<typeof import('./store')>()),
  saveReview: vi.fn(async (repId: string, card: CardRow, r: { at?: Date; correct: boolean; source: string; id?: string; gameSpeed?: string | null }) => { saved.push({ repId, card, ...r }); }),
}));
const { applyGameReview, gameFailId } = await import('./gamesStore');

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

  it('una partida más antigua que el último repaso cuenta el acierto pero no cambia la tarjeta', async () => {
    const cards = studied(); // repasadas el día 1
    const before = JSON.stringify([...cards.entries()]);
    expect(await applyGameReview(game(FULL, day(0)), [book], cards, day(20))).toBe(5);
    expect(saved).toHaveLength(5);
    expect(saved.every((s) => s.correct && s.source === 'game' && s.at?.getTime() === day(0).getTime())).toBe(true);
    expect(JSON.stringify([...cards.entries()])).toBe(before);
    expect(saved.every((s) => new Date(s.card.fsrs!.last_review!).getTime() === day(1).getTime())).toBe(true);
  });

  it('reprocesar una partida antigua usa los mismos ids (no duplica)', async () => {
    const cards = studied();
    await applyGameReview(game(FULL, day(0)), [book], cards, day(20));
    const first = saved.map((s) => s.id);
    saved.length = 0;
    await applyGameReview(game(FULL, day(0)), [book], cards, day(20));
    expect(saved.map((s) => s.id)).toEqual(first);
    expect(new Set(first).size).toBe(5);
  });

  it('procesadas por fecha (de más antigua a más nueva) la nueva no queda pisada por la vieja', async () => {
    const cards = studied();
    await applyGameReview(game(FULL, day(5)), [book], cards, day(20));
    saved.length = 0;
    // Una partida del día 3 llega después de la del día 5: ya hay un repaso más reciente.
    await applyGameReview(game(FULL + ' ', day(3)), [book], cards, day(20));
    expect(saved.every((s) => new Date(s.card.fsrs!.last_review!).getTime() === day(5).getTime())).toBe(true);
  });

  it('un acierto sin tarjeta estudiada la deja aprendida, con el plazo desde hoy', async () => {
    const cards = new Map<string, CardRow>();
    expect(await applyGameReview(game(FULL, day(10)), [book], cards, day(20))).toBe(5);
    expect(saved).toHaveLength(5);
    for (const s of saved) {
      expect(s.correct).toBe(true);
      expect(isLearned(s.card)).toBe(true);
      expect(new Date(s.card.fsrs!.last_review!).getTime()).toBe(day(10).getTime());
      expect(new Date(s.card.due!).getTime()).toBe(day(20).getTime() + LEARNED_DAYS * 86400e3);
      expect(s.card.successes).toBe(1);
    }
    expect(cards.size).toBe(5);
  });

  it('una tarjeta solo vista con la flecha también queda aprendida', async () => {
    const from = book.rep.root;
    const m = book.rep.moves.get(from)![0];
    const cards = new Map<string, CardRow>([[cardKey(from, m.to), { epd: from, to: m.to, fsrs: null, due: null, successes: 0, failures: 0, streak: 0, seen: day(2).toISOString() }]]);
    await applyGameReview(game(FULL, day(10)), [book], cards, day(20));
    expect(isLearned(cards.get(cardKey(from, m.to)))).toBe(true);
  });

  it('un acierto sin estudiar no pisa un repaso más reciente', async () => {
    const cards = studied(); // repasadas el día 1
    const first = [...cards.values()][0];
    const recent = grade(undefined, first.epd, true, day(15), first.to);
    cards.set(cardKey(first.epd, first.to), recent);
    saved.length = 0;
    await applyGameReview(game(FULL, day(10)), [book], cards, day(20));
    // La tarjeta sigue con su repaso del día 15; el acierto se cuenta igualmente en el historial.
    expect(cards.get(cardKey(first.epd, first.to))).toBe(recent);
    const s = saved.find((x) => x.card.epd === first.epd && x.card.to === first.to)!;
    expect(s.card).toBe(recent);
    expect(s.correct).toBe(true);
  });

  it('transponer a otro repertorio propio no es fallo', async () => {
    const other = { id: 'b', name: 'B', rep: importPgn('1. d4 d5 2. c4 *', 'white').repertoire! };
    const cards = studied();
    // 1. d4 d5 2. c4 está en B, no en A: nunca es fallo de A.
    await applyGameReview(game('1. d4 d5 2. c4 *', day(10)), [book, other], cards, day(20));
    expect(saved.every((s) => s.correct)).toBe(true);
  });

  it('un fallo cuenta como en estudio: suma fallo, baja la estabilidad y vuelve a tocar ya', async () => {
    const cards = studied();
    const k = cardKey(book.rep.root, [...book.rep.moves.get(book.rep.root)!][0].to);
    const before = cards.get(k)!;
    const n = await applyGameReview(game('1. d4 d5 *', day(10)), [book], cards, day(20));
    expect(n).toBe(1);
    const s = saved[0];
    expect(s.correct).toBe(false);
    expect(s.card.failures).toBe(before.failures + 1);
    expect(s.card.fsrs!.stability).toBeLessThan(before.fsrs!.stability);
    expect(new Date(s.card.due!).getTime()).toBeLessThanOrEqual(day(20).getTime());
  });

  it('un fallo con la tarjeta nueva se guarda en el historial sin crear programación', async () => {
    const cards = new Map<string, CardRow>();
    const n = await applyGameReview(game('1. d4 d5 *', day(10)), [book], cards, day(20));
    expect(n).toBe(1);
    expect(saved).toHaveLength(1);
    expect(saved[0].correct).toBe(false);
    expect(saved[0].source).toBe('game');
    expect(saved[0].card.fsrs).toBeNull();
    expect(saved[0].card.failures).toBe(0);
  });

  it('el fallo con tarjeta nueva no se duplica al reprocesar (mismo id)', async () => {
    const cards = new Map<string, CardRow>();
    await applyGameReview(game('1. d4 d5 *', day(10)), [book], cards, day(20));
    const first = saved[0].id;
    saved.length = 0;
    await applyGameReview(game('1. d4 d5 *', day(10)), [book], cards, day(20));
    expect(saved[0].id).toBe(first);
    expect(first).toBeTruthy();
  });

  it('un fallo en una partida anterior al último repaso cuenta pero no cambia la tarjeta', async () => {
    const cards = studied();
    const before = JSON.stringify([...cards.entries()]);
    expect(await applyGameReview(game('1. d4 d5 *', day(0)), [book], cards, day(20))).toBe(1);
    expect(saved[0].correct).toBe(false);
    expect(JSON.stringify([...cards.entries()])).toBe(before);
  });

  it('el id del fallo al reprocesar es el mismo que al importar (no se cuenta dos veces)', async () => {
    const cards = new Map<string, CardRow>();
    await applyGameReview(game('1. d4 d5 *', day(10)), [book], cards, day(20));
    const to = [...book.rep.moves.get(book.rep.root)!][0].to;
    expect(saved[0].id).toBe(await gameFailId('1. d4 d5 *', 'a', to));
  });

  it('en bullet el fallo se guarda también, con su ritmo para filtrar al contar', async () => {
    expect(await applyGameReview(game('1. d4 d5 *', day(10), { speed: 'bullet' }), [book], studied(), day(20))).toBe(1);
    expect(saved[0].correct).toBe(false);
    expect(saved[0].gameSpeed).toBe('bullet');
  });

  it('los aciertos también llevan el ritmo de la partida', async () => {
    await applyGameReview(game(FULL, day(10), { speed: 'rapid' }), [book], studied(), day(20));
    expect(saved.length).toBe(5);
    expect(saved.every((s) => s.gameSpeed === 'rapid')).toBe(true);
  });

  it('sin fecha de partida no se hace nada', async () => {
    expect(await applyGameReview(game(FULL, day(10), { played: null }), [book], studied(), day(20))).toBe(0);
  });
});
