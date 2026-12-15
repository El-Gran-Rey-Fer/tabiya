import { describe, expect, it } from 'vitest';
import { importPgn } from './repertoire';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { classifySpeed, gameLine, gamePositions, moveSquares, outcome, parseGames, viewerPly, playerNames, userColor, eloPair } from './games';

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

  it('gamePositions: una posición más que jugadas, empezando por la inicial', () => {
    const [a] = parseGames(two);
    const p = gamePositions(a.pgn);
    expect(p.complete).toBe(true);
    expect(p.sans).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'd3', 'Bc5', 'c3']);
    expect(p.epds).toHaveLength(p.sans.length + 1);
    expect(p.epds[0]).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -');
    // Tras 1.e4 la casilla de captura al paso solo cuenta si hay peón que pueda tomar: el EPD de chessops no la pone.
    expect(p.epds[1]).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -');
    // Las mismas posiciones y jugadas que el visor.
    const line = gameLine(a.pgn)!;
    expect(p.sans).toEqual(line.sans);
    expect(p.epds.slice(0, -1)).toEqual(line.fens.slice(0, -1).map((f) => f.split(' ').slice(0, 4).join(' ')));
  });

  it('gamePositions: el enroque y el SAN canónico', () => {
    const p = gamePositions('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O Nf6 5. Nc3 *');
    expect(p.sans[6]).toBe('O-O');
    expect(p.epds).toHaveLength(10);
    // Tras 4.O-O el rey blanco está en g1 y la torre en f1.
    expect(p.epds[7]).toContain('RNBQ1RK1');
    // Una jugada con otra escritura (Nbd7 sin ambigüedad se escribe Nd7) se guarda en su forma canónica.
    expect(gamePositions('1. d4 d5 2. Nf3 Nf6 3. Nc3 Nbd7 *').sans[5]).toBe('Nbd7');
    expect(gamePositions('1. e4 e5 2. Ng1f3 *').sans[2]).toBe('Nf3');
  });

  it('gamePositions: la posición inicial sale de la cabecera FEN', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    const p = gamePositions(`[SetUp "1"]\n[FEN "${fen}"]\n\n1. e4 Kd7 *`);
    expect(p.epds[0]).toBe('4k3/8/8/8/8/8/4P3/4K3 w - -');
    expect(p.sans).toEqual(['e4', 'Kd7']);
    expect(p.complete).toBe(true);
    // Si ni la cabecera FEN vale, la inicial estándar y sin jugadas.
    const bad = gamePositions('[SetUp "1"]\n[FEN "esto no es un FEN"]\n\n1. e4 e5 *');
    expect(bad).toEqual({ epds: ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -'], sans: [], complete: false });
  });

  it('gamePositions: una jugada ilegal o un PGN ilegible devuelven la parte válida, con complete = false', () => {
    const p = gamePositions('1. e4 e5 2. Ke4 Nc6 *');
    expect(p.complete).toBe(false);
    expect(p.sans).toEqual(['e4', 'e5']);
    expect(p.epds).toHaveLength(3);
    // Nunca queda una partida sin fila: al menos la posición inicial.
    const vacia = gamePositions('');
    expect(vacia).toEqual({ epds: ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -'], sans: [], complete: false });
    expect(gamePositions('esto no es un PGN').epds).toEqual(vacia.epds);
    expect(gamePositions('1. Ke4 *')).toEqual({ ...vacia, complete: false });
  });

  it('transposición: la Apertura de alfil y los Cuatro caballos terminan en la misma posición', () => {
    const alfil = gamePositions('1. e4 e5 2. Bc4 Nf6 3. Nc3 Nc6 4. Nf3 *');
    // El libro de los Cuatro caballos, tal como lo arma un repertorio (se mira por posición, no por jugada).
    const libro = importPgn('1. e4 e5 2. Nf3 Nc6 3. Nc3 Nf6 4. Bc4 *', 'white').repertoire!;
    const cuatro = gamePositions('1. e4 e5 2. Nf3 Nc6 3. Nc3 Nf6 4. Bc4 *');
    expect(alfil.epds.at(-1)).toBe(cuatro.epds.at(-1));
    // Las posiciones de la partida de alfil que están en el libro de los Cuatro caballos: la inicial, 1.e4, 1...e5 y,
    // por transposición, la final. Las de en medio (con el alfil ya en c4) no.
    expect(alfil.epds.map((e, i) => (libro.positions.has(e) ? i : -1)).filter((i) => i >= 0)).toEqual([0, 1, 2, 7]);
    // Por caminos distintos: a mitad de camino no coinciden.
    expect(alfil.epds[3]).not.toBe(cuatro.epds[3]);
  });

  it('partida que termina dentro del libro: sus posiciones incluyen la final', () => {
    const rep = importPgn('1. e4 c6 2. d4 d5 3. e5 *', 'black').repertoire!;
    const [, b] = parseGames(two);
    const p = gamePositions(b.pgn);
    expect(p.epds.every((e) => rep.positions.has(e))).toBe(true);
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
    // El rival se sale en la jugada 6: se abre en la posición 5, justo antes.
    expect(viewerPly({ kind: 'gap', ply: 6 })).toBe(5);
    expect(viewerPly({ kind: 'mine', ply: 5 })).toBe(4);
    expect(viewerPly({ kind: 'end', ply: 7 })).toBe(6);
    // Partida que acaba dentro del libro: se abre en la posición final, no en la penúltima.
    const [, b] = parseGames(two);
    expect(viewerPly({ kind: 'inside', ply: gameLine(b.pgn)!.sans.length })).toBe(4);
    // Nunca antes de la inicial.
    expect(viewerPly({ kind: 'mine', ply: 1 })).toBe(0);
    expect(viewerPly({ kind: 'mine', ply: 0 })).toBe(0);
  });
});

describe('eloPair', () => {
  it('da tu Elo y el del rival según el color', () => {
    expect(eloPair({ whiteElo: 1650, blackElo: 1800 }, 'white')).toEqual({ user: 1650, opponent: 1800 });
    expect(eloPair({ whiteElo: 1650, blackElo: 1800 }, 'black')).toEqual({ user: 1800, opponent: 1650 });
  });
  it('deja null lo que falta', () => {
    expect(eloPair({ whiteElo: 1650 }, 'black')).toEqual({ user: null, opponent: 1650 });
    expect(eloPair({}, 'white')).toEqual({ user: null, opponent: null });
  });
});
