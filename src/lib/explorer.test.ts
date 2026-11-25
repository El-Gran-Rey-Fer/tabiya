import { describe, expect, it } from 'vitest';
import sql from '../../supabase/migrations/20261215000000_lo_que_no_cubres.sql?raw';
import { bucketOf, DEFAULT_LEVEL, GAP_MIN_SHARE, MIN_GAMES, gapsAt, rivalPositions, shareOf, type ExplorerData } from './explorer';
import { importPgn } from './repertoire';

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
