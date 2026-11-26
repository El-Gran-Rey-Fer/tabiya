import { describe, expect, it } from 'vitest';
import sql from '../../supabase/migrations/20261215000000_lo_que_no_cubres.sql?raw';
import { bucketOf, DEFAULT_LEVEL, GAP_MIN_SHARE, MIN_GAMES, gapsAt, lichessOrder, rivalPositions, shareOf, type ExplorerData } from './explorer';
import { importPgn, type RepMove, type Repertoire } from './repertoire';

const d: ExplorerData = { total: 1000, moves: [
  { uci: 'g8f6', san: 'Nf6', n: 400 }, { uci: 'b8c6', san: 'Nc6', n: 350 },
  { uci: 'd7d6', san: 'd6', n: 200 }, { uci: 'f7f5', san: 'f5', n: 30 },
] };

describe('explorador de Lichess', () => {
  it('porcentaje de cada jugada del rival', () => {
    expect(shareOf(d, 'Nf6')).toBeCloseTo(0.4);
    expect(shareOf(d, 'h5')).toBe(0);
    expect(shareOf({ total: 5, moves: [] }, 'Nf6')).toBeUndefined(); // pocas partidas: sin porcentaje
    expect(shareOf(undefined, 'Nf6')).toBeUndefined();
  });
  it('huecos: lo que se juega a menudo y no tienes', () => {
    expect(gapsAt(d, ['Nc6']).map((m) => m.san)).toEqual(['Nf6', 'd6']); // f5 (3 %) no cuenta
    expect(gapsAt(d, ['Nf6', 'Nc6', 'd6'])).toEqual([]);
  });
  it('solo se piden las posiciones en las que mueve el rival', () => {
    const rep = importPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 *', 'white').repertoire!;
    const epds = rivalPositions(rep);
    expect(epds.length).toBe(3); // tras 1.e4, 2.Nf3 y 3.Bb5
    expect(epds.every((e) => e.split(' ')[1] === 'b')).toBe(true);
  });
});

describe('nivel de los rivales', () => {
  it('es uno solo para todo el mundo: todos los niveles y todos los ritmos', async () => {
    const { DEFAULT_LEVEL, ALL_RATINGS, ALL_SPEEDS, bucketOf } = await import('./explorer');
    expect(DEFAULT_LEVEL).toEqual({ ratings: ALL_RATINGS, speeds: ALL_SPEEDS });
    // Es la clave de la caché común: la descarga de la base de datos (pg_cron) usa exactamente esta.
    expect(bucketOf(DEFAULT_LEVEL)).toBe('0,1000,1200,1400,1600,1800,2000,2200,2500|blitz,bullet,classical,correspondence,rapid,ultraBullet');
  });
});

describe('lo que no cubres (cálculo del servidor)', () => {
  // El cálculo vive en la migración; sus constantes tienen que ser las de la app.
  it('usa los mismos umbrales que la app', () => {
    expect(sql).toContain(`c_min_games constant numeric := ${MIN_GAMES};`);
    expect(sql).toContain(`c_min_share constant numeric := ${GAP_MIN_SHARE};`);
  });
  it('usa el mismo nivel de Lichess que la descarga y la app', () => {
    expect(sql).toContain(`select '${bucketOf(DEFAULT_LEVEL)}'::text`);
  });
});

describe('ordenar por Lichess', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -'.split(' ').slice(0, 4).join(' ');
  const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -';
  const mk = (from: string, san: string, ours: boolean, priority: number, to = `${from}>${san}`): RepMove =>
    ({ from, to, san, uci: san.toLowerCase(), ours, priority });
  /** Repertorio de blancas con un nodo propio y un nodo del rival (negras mueven tras 1.e4). */
  const repWith = (rival: RepMove[]): Repertoire => ({
    color: 'white', root: start, positions: new Map([[start, ''], [afterE4, '']]),
    moves: new Map([[start, [mk(start, 'e4', true, 1, afterE4), mk(start, 'd4', true, 0)]], [afterE4, rival]]),
  });
  const lichess = (total: number, moves: [string, number][]) =>
    new Map([[afterE4, { total, moves: moves.map(([san, n]) => ({ uci: san.toLowerCase(), san, n })) }]]);
  const order = (changed: RepMove[]) => [...changed].sort((a, b) => b.priority! - a.priority!).map((m) => m.san);

  it('pone primero la más jugada', () => {
    const rep = repWith([mk(afterE4, 'c5', false, 3), mk(afterE4, 'e5', false, 2), mk(afterE4, 'e6', false, 1)]);
    const changed = lichessOrder(rep, lichess(1000, [['e5', 500], ['c5', 300], ['e6', 100]]));
    expect(changed.map((m) => [m.san, m.priority]).sort()).toEqual([['c5', 2], ['e5', 3]]); // e6 ya tenía 1
    expect(order(changed)).toEqual(['e5', 'c5']);
  });
  it('los empates conservan el orden actual', () => {
    const rep = repWith([mk(afterE4, 'c5', false, 3), mk(afterE4, 'e5', false, 2), mk(afterE4, 'e6', false, 1)]);
    // c5 y e5 empatan: siguen c5, e5; e6 sube al primer puesto
    const changed = lichessOrder(rep, lichess(1000, [['e6', 400], ['c5', 300], ['e5', 300]]));
    expect(order(changed)).toEqual(['e6', 'c5', 'e5']);
  });
  it('lo que Lichess no muestra va al final, en su orden', () => {
    const rep = repWith([mk(afterE4, 'a6', false, 3), mk(afterE4, 'b6', false, 2), mk(afterE4, 'e5', false, 1)]);
    const changed = lichessOrder(rep, lichess(1000, [['e5', 600]]));
    expect(order(changed)).toEqual(['e5', 'a6', 'b6']);
  });
  it('con menos de MIN_GAMES partidas no toca nada', () => {
    const rep = repWith([mk(afterE4, 'c5', false, 2), mk(afterE4, 'e5', false, 1)]);
    expect(lichessOrder(rep, lichess(MIN_GAMES - 1, [['e5', 15], ['c5', 1]]))).toEqual([]);
    expect(lichessOrder(rep, new Map())).toEqual([]);
  });
  it('no toca las jugadas propias ni posiciones con una sola jugada', () => {
    const rep = repWith([mk(afterE4, 'c5', false, 2), mk(afterE4, 'e5', false, 1)]);
    const data = lichess(1000, [['e5', 600], ['c5', 100]]);
    data.set(start, { total: 1000, moves: [{ uci: 'd2d4', san: 'd4', n: 900 }, { uci: 'e2e4', san: 'e4', n: 100 }] });
    expect(lichessOrder(rep, data).every((m) => !m.ours && m.from === afterE4)).toBe(true);
    expect(lichessOrder(repWith([mk(afterE4, 'c5', false, 1)]), lichess(1000, [['c5', 5]]))).toEqual([]);
  });
  it('es idempotente: con el orden ya aplicado no devuelve nada', () => {
    const rep = repWith([mk(afterE4, 'c5', false, 3), mk(afterE4, 'e5', false, 2), mk(afterE4, 'e6', false, 1)]);
    const data = lichess(1000, [['e5', 500], ['c5', 300], ['e6', 100]]);
    const changed = lichessOrder(rep, data);
    const applied = new Map(rep.moves);
    const list = applied.get(afterE4)!.map((m) => changed.find((c) => c.san === m.san) ?? m).sort((a, b) => b.priority! - a.priority!);
    applied.set(afterE4, list);
    expect(lichessOrder({ ...rep, moves: applied }, data)).toEqual([]);
  });
  it('empareja por SAN: el enroque guardado como e1h1 cuenta igual', () => {
    const castle = { ...mk(afterE4, 'O-O', false, 2), uci: 'e8h8' }; // Lichess lo da como e8g8
    const rep = repWith([castle, mk(afterE4, 'e5', false, 1)]);
    const data: Map<string, ExplorerData> = new Map([[afterE4, { total: 1000, moves: [
      { uci: 'e8g8', san: 'O-O', n: 100 }, { uci: 'e7e5', san: 'e5', n: 700 },
    ] }]]);
    expect(order(lichessOrder(rep, data))).toEqual(['e5', 'O-O']);
  });
});
