import { describe, expect, it } from 'vitest';
import { importPgn } from './repertoire';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { bestRepertoire, classifySpeed, deviation, gameLine, moveSquares, outcome, parseGames, viewerPly, playerNames, userColor } from './games';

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

  it('gameLine: la partida jugada a jugada para el visor', () => {
    const [a] = parseGames(two);
    const line = gameLine(a.pgn)!;
    // 9 jugadas (5.c3 incluida): una posición más que jugadas, empezando por la inicial.
    expect(line.sans).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'd3', 'Bc5', 'c3']);
    expect(line.fens).toHaveLength(line.sans.length + 1);
    expect(line.squares).toHaveLength(line.sans.length);
    expect(line.fens[0]).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(line.squares[0]).toEqual(['e2', 'e4']);
    expect(line.squares[1]).toEqual(['e7', 'e5']);
    // La posición antes de 4...Bc5 (la que abre el visor en esa desviación) es la 8ª: tras 4.d3, con negras a mover.
    expect(line.fens[7].split(' ')[1]).toBe('b');
    expect(line.fens[7]).toContain('PPP2PPP');
    // Sin partida o con una jugada ilegal no se rompe: devuelve lo que pudo leer.
    expect(gameLine('')).toBeUndefined();
    expect(gameLine('1. e4 e5 2. Ke4 *')!.sans).toEqual(['e4', 'e5']);
  });

  it('gameLine: enroque como jugada de rey', () => {
    const line = gameLine('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O *')!;
    expect(line.sans.at(-1)).toBe('O-O');
    // El enroque se dibuja hasta la casilla final del rey (g1), no hasta la torre.
    expect(line.squares.at(-1)).toEqual(['e1', 'g1']);
  });

  it('moveSquares: el enroque corto y el largo terminan en g y c', () => {
    const pos = Chess.fromSetup(parseFen('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1').unwrap()).unwrap();
    expect(moveSquares(pos, parseSan(pos, 'O-O')!)).toEqual(['e1', 'g1']);
    expect(moveSquares(pos, parseSan(pos, 'O-O-O')!)).toEqual(['e1', 'c1']);
    expect(moveSquares(pos, parseSan(pos, 'Rb1')!)).toEqual(['a1', 'b1']);
    pos.play(parseSan(pos, 'Rb1')!);
    expect(moveSquares(pos, parseSan(pos, 'O-O-O')!)).toEqual(['e8', 'c8']);
  });

  it('viewerPly: el visor se abre antes de la jugada que se salió, o en la final si no se salió', () => {
    const italiana = importPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 *', 'white').repertoire!;
    const [a] = parseGames(two);
    // El rival se sale en 3...Nf6 (jugada 6): se abre en la posición 5, justo antes.
    const d = deviation(italiana, a.pgn)!;
    expect(d).toMatchObject({ kind: 'gap', ply: 6 });
    expect(viewerPly(d)).toBe(5);
    // Partida que acaba dentro del libro: se abre en la posición final, no en la penúltima.
    const rep = importPgn('1. e4 c6 2. d4 d5 3. e5 *', 'black').repertoire!;
    const [, b] = parseGames(two);
    const inside = deviation(rep, b.pgn)!;
    expect(inside.kind).toBe('inside');
    expect(viewerPly(inside)).toBe(gameLine(b.pgn)!.sans.length);
    expect(viewerPly({ kind: 'mine', ply: 1 })).toBe(0);
  });
});
