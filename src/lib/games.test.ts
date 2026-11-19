import { describe, expect, it } from 'vitest';
import { importPgn } from './repertoire';
import { bestRepertoire, classifySpeed, deviation, outcome, parseGames, playerNames, userColor } from './games';

const two = `[Event "Liga de rápidas"]
[Date "2025.03.15"]
[White "Barbas, Fernando"]
[Black "García, Ana"]
[WhiteElo "1650"]
[BlackElo "1702"]
[Result "1-0"]
[TimeControl "1500+5"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 Bc5 5. c3 1-0

[Event "Rated Blitz game"]
[Site "https://lichess.org/AbCdEf12"]
[UTCDate "2026.11.10"]
[UTCTime "20:15:03"]
[White "rival123"]
[Black "fer_lichess"]
[Result "1/2-1/2"]
[TimeControl "180+2"]

1. e4 c6 2. d4 d5 1/2-1/2
`;

describe('partidas', () => {
  it('separa un PGN y lee sus datos', () => {
    const g = parseGames(two);
    expect(g).toHaveLength(2);
    expect(g[0]).toMatchObject({ white: 'Barbas, Fernando', whiteElo: 1650, date: '2025-03-15', speed: 'rapid', result: '1-0' });
    expect(g[1]).toMatchObject({ lichessId: 'AbCdEf12', playedAt: '2026-11-10T20:15:03Z', speed: 'blitz' });
    expect(playerNames(g)[0].count).toBe(1);
  });

  it('clasifica el ritmo como lo cuentas tú (FIDE) y como Lichess', () => {
    expect(classifySpeed('1500+5')).toBe('rapid'); // liga de rápidas 25+5
    expect(classifySpeed('5400+30')).toBe('classical'); // 90+30
    expect(classifySpeed('1800+30')).toBe('classical'); // sociales 30+30
    expect(classifySpeed('300+3')).toBe('blitz');
    expect(classifySpeed('60+0')).toBe('bullet');
    expect(classifySpeed('600+0', 'lichess')).toBe('rapid');
    expect(classifySpeed('-')).toBe('correspondence');
    expect(classifySpeed(undefined)).toBeUndefined();
  });

  it('sabe con qué color jugaste y el resultado desde tu lado', () => {
    const [a, b] = parseGames(two);
    expect(userColor(a, ['barbas, fernando'])).toBe('white');
    expect(userColor(b, ['FER_LICHESS'])).toBe('black');
    expect(userColor(b, ['otro'])).toBeUndefined();
    expect(outcome('0-1', 'black')).toBe('win');
    expect(outcome('1-0', 'black')).toBe('loss');
  });

  it('dónde se sale del libro, y qué repertorio encaja mejor', () => {
    const italiana = importPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 (3... Bc5 4. c3) 4. d3 Be7 *', 'white').repertoire!;
    const otro = importPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 *', 'white').repertoire!;
    const [a] = parseGames(two);
    // 4...Bc5 no está en el libro tras 4.d3 (el libro espera Be7): se salió el rival.
    expect(deviation(italiana, a.pgn)).toMatchObject({ kind: 'gap', ply: 8, expected: ['Be7'], played: 'Bc5', bookPlies: 7 });
    // En el otro repertorio te saliste tú en 3.Bc4 (libro: Bb5).
    expect(deviation(otro, a.pgn)).toMatchObject({ kind: 'mine', ply: 5, expected: ['Bb5'], played: 'Bc4' });
    const best = bestRepertoire([{ id: 'o', rep: otro }, { id: 'i', rep: italiana }], 'white', a.pgn)!;
    expect(best.item.id).toBe('i');
    // Fin de la preparación
    const corto = importPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 *', 'white').repertoire!;
    expect(deviation(corto, a.pgn)).toMatchObject({ kind: 'end', ply: 7, played: 'd3' });
    // Un repertorio de negras no cuenta para una partida con blancas
    expect(bestRepertoire([{ id: 'n', rep: importPgn('1. e4 e5 *', 'black').repertoire! }], 'white', a.pgn)).toBeUndefined();
  });

  it('partida que termina dentro del libro', () => {
    const rep = importPgn('1. e4 c6 2. d4 d5 3. e5 *', 'black').repertoire!;
    const [, b] = parseGames(two);
    expect(deviation(rep, b.pgn)).toMatchObject({ kind: 'inside', bookPlies: 4 });
  });
});
