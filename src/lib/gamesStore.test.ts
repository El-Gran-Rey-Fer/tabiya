import { beforeEach, describe, expect, it } from 'vitest';
import { gamePositions } from './games';
import { importPgn } from './repertoire';
import { getPositionsProgress, positionsRow, resetPositionsBackfill, reviewFailures, startPositionsBackfill, type BackfillDeps, type BookExit } from './gamesStore';

const rep = (pgn: string, color: 'white' | 'black') => importPgn(pgn, color).repertoire!;
// La posición tras 1.e4 e5, con blancas a mover: ahí fallas si no juegas lo de tu libro.
const E4E5 = gamePositions('1. e4 e5 *').epds[2];
const day = (d: number) => new Date(Date.UTC(2026, 10, d));

describe('fallos que se registran al importar (libro unido por color)', () => {
  const a = { id: 'a', rep: rep('1. e4 e5 2. Nf3 *', 'white') };
  const b = { id: 'b', rep: rep('1. e4 e5 2. Nf3 (2. Bc4) *', 'white') };
  const negras = { id: 'c', rep: rep('1. e4 e5 2. Nc3 *', 'black') };
  const exit = (gameId: string, at: Date, over: Partial<BookExit> = {}): BookExit => ({ gameId, color: 'white', epd: E4E5, played: 'd4', at, ...over });

  it('cada jugada tuya del libro unido falla una vez, sin repetir por destino', () => {
    const f = reviewFailures([exit('g1', day(5))], [a, b]);
    expect(f.map((x) => x.to).length).toBe(2); // 2.Nf3 (en los dos repertorios) cuenta una vez, y 2.Bc4
    expect(new Set(f.map((x) => x.to)).size).toBe(2);
    expect(f.every((x) => x.gameId === 'g1' && x.epd === E4E5 && x.played === 'd4')).toBe(true);
  });

  it('el repaso se apunta al primer repertorio (menor id) que tiene esa jugada', () => {
    const f = reviewFailures([exit('g1', day(5))], [b, a]); // da igual el orden en que lleguen
    const nf3 = f.find((x) => x.to === a.rep.moves.get(E4E5)![0].to)!;
    expect(nf3.repId).toBe('a');
    const bc4 = f.find((x) => x.to !== nf3.to)!;
    expect(bc4.repId).toBe('b');
  });

  it('por posición solo cuenta la salida más reciente', () => {
    const f = reviewFailures([exit('viejo', day(1), { played: 'a3' }), exit('nuevo', day(9), { played: 'h3' }), exit('medio', day(4))], [a]);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ gameId: 'nuevo', played: 'h3', at: day(9) });
  });

  it('un repertorio del otro color no cuenta, y una posición sin jugadas tuyas no falla nada', () => {
    expect(reviewFailures([exit('g1', day(5))], [negras])).toEqual([]);
    expect(reviewFailures([exit('g1', day(5), { epd: gamePositions('1. d4 *').epds[1] })], [a, b])).toEqual([]);
    expect(reviewFailures([], [a])).toEqual([]);
  });

  it('el mismo EPD en los dos libros no se mezcla: cada color con sus jugadas', () => {
    // Para negras, la misma posición no tiene jugadas tuyas en este repertorio de negras.
    const f = reviewFailures([exit('g1', day(5), { color: 'black' })], [a, negras]);
    expect(f).toEqual([]);
  });
});

describe('relleno de las posiciones de las partidas antiguas', () => {
  beforeEach(() => resetPositionsBackfill());
  const pgns = Array.from({ length: 5 }, (_, i) => ({ id: `g${i}`, pgn: i === 4 ? '1. e4 e5 2. Ke4 *' : '1. e4 e5 2. Nf3 *' }));
  function fake(over: Partial<BackfillDeps> = {}) {
    const pending = [...pgns];
    const saved: { game_id: string; epds: string[]; sans: string[] }[] = [];
    const deps: BackfillDeps = {
      count: async () => pending.length,
      missing: async (n) => pending.slice(0, n),
      save: async (rows) => { saved.push(...rows); rows.forEach((r) => pending.splice(pending.findIndex((p) => p.id === r.game_id), 1)); },
      online: () => true,
      yieldThread: async () => {},
      ...over,
    };
    return { deps, saved, pending };
  }

  it('guarda las posiciones de todas, avisa del progreso y de que hay que recargar', async () => {
    const { deps, saved } = fake();
    await startPositionsBackfill('u1', deps);
    expect(saved.map((r) => r.game_id)).toEqual(['g0', 'g1', 'g2', 'g3', 'g4']);
    expect(saved[0].epds).toHaveLength(4);
    expect(saved[4].epds).toHaveLength(1); // la jugada ilegal: solo la posición inicial, sin dejarla sin fila
    expect(saved.every((r) => r.epds.length === r.sans.length + 1)).toBe(true);
    expect(getPositionsProgress()).toMatchObject({ total: 5, done: 5, running: false, error: null });
    expect(getPositionsProgress().reloads).toBeGreaterThan(0);
  });

  it('va por trozos de 200 y cede el hilo dentro de cada trozo y entre ellos', async () => {
    const many = Array.from({ length: 450 }, (_, i) => ({ id: `m${i}`, pgn: '1. e4 *' }));
    const sizes: number[] = [];
    let yields = 0;
    const left = [...many];
    await startPositionsBackfill('u1', {
      count: async () => left.length, online: () => true, yieldThread: async () => { yields++; },
      missing: async (n) => { sizes.push(Math.min(n, left.length)); return left.slice(0, n); },
      save: async (rows) => { left.splice(0, rows.length); },
    });
    expect(sizes).toEqual([200, 200, 50, 0]);
    // Dentro de cada trozo se cede cada 20 partidas (10 + 10 + 2) y además una vez al acabar cada trozo (3).
    expect(yields).toBe(25);
    expect(getPositionsProgress()).toMatchObject({ total: 450, done: 450, running: false });
  });

  it('sin pendientes o sin conexión no hace nada', async () => {
    let calls = 0;
    await startPositionsBackfill('u1', { ...fake().deps, online: () => false, count: async () => { calls++; return 3; } });
    expect(calls).toBe(0);
    await startPositionsBackfill('u1', { ...fake().deps, count: async () => 0 });
    expect(getPositionsProgress()).toMatchObject({ total: 0, running: false });
  });

  it('un error de red lo detiene en silencio; otro error se enseña', async () => {
    let n = 0;
    const net = fake({ save: async () => { n++; throw new Error('TypeError: Failed to fetch'); } });
    await startPositionsBackfill('u1', net.deps);
    expect(n).toBe(1);
    expect(getPositionsProgress()).toMatchObject({ running: false, error: null });
    resetPositionsBackfill();
    await startPositionsBackfill('u1', fake({ save: async () => { throw new Error('permission denied'); } }).deps);
    expect(getPositionsProgress()).toMatchObject({ running: false, error: 'permission denied' });
  });

  it('si ya corre, no empieza otra vez; si ya acabó, tampoco', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const first = fake({ yieldThread: () => gate });
    const running = startPositionsBackfill('u1', first.deps);
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    let second = 0;
    await startPositionsBackfill('u1', { ...fake().deps, count: async () => { second++; return 1; } });
    expect(second).toBe(0);
    release();
    await running;
    await startPositionsBackfill('u1', { ...fake().deps, count: async () => { second++; return 1; } });
    expect(second).toBe(0);
  });

  it('otra cuenta en la misma pestaña sí se rellena, aunque la primera ya acabara', async () => {
    await startPositionsBackfill('u1', fake().deps);
    let calls = 0;
    await startPositionsBackfill('u1', { ...fake().deps, count: async () => { calls++; return 0; } });
    expect(calls).toBe(0);
    await startPositionsBackfill('u2', { ...fake().deps, count: async () => { calls++; return 0; } });
    expect(calls).toBe(1);
  });

  it('el relleno sube las posiciones en trozos pequeños y cede el hilo cada 20 partidas', async () => {
    const left = Array.from({ length: 45 }, (_, i) => ({ id: `y${i}`, pgn: '1. e4 *' }));
    let yields = 0;
    await startPositionsBackfill('u3', {
      count: async () => left.length, online: () => true, yieldThread: async () => { yields++; },
      missing: async (n) => left.slice(0, n), save: async (rows) => { left.splice(0, rows.length); },
    });
    expect(yields).toBe(2 + 1);
  });

  it('si el servidor devuelve otra vez lo ya guardado, para en vez de dar vueltas', async () => {
    const { deps } = fake({ save: async () => {} });
    await startPositionsBackfill('u1', deps);
    expect(getPositionsProgress().running).toBe(false);
    expect(getPositionsProgress().error).toMatch(/ya guardadas/);
  });
});

describe('la fila de posiciones que se guarda de cada partida', () => {
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
  it('una partida entera guarda todas sus posiciones', () => {
    const r = positionsRow('g', '1. e4 e5 2. Nf3 Nc6 *');
    expect(r.game_id).toBe('g');
    expect(r.epds).toHaveLength(5);
    expect(r.sans).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });
  it('con una jugada ilegal en la 8 solo se guarda la posición inicial (sin libro, no un "dentro" falso)', () => {
    const r = positionsRow('g', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. Ke4 Nf6 *');
    expect(r.epds).toEqual([START]);
    expect(r.sans).toEqual([]);
  });
  it('con una jugada nula (--) en la 8 pasa lo mismo', () => {
    const r = positionsRow('g', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O -- 5. d3 *');
    expect(r.epds).toEqual([START]);
    expect(r.sans).toEqual([]);
  });
});
