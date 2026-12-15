import { describe, expect, it } from 'vitest';
import { cardPositions, chaptersColor, importPgn, boardMove, lichessStudyId, pgnChapters, epdAfter } from './repertoire';

// Repertorio de negras contra 1.e4 con una variante y una transposición:
// 1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5  y  1.Nf3 Nc6 2.e4 e5 (misma posición tras 2...e5)
const REP = `
[Event "Repertorio"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 (3. Bb5 a6) 3... Bc5 *

[Event "Transposición"]

1. Nf3 Nc6 2. e4 e5 *
`;

describe('importPgn', () => {
  const { repertoire, errors, games } = importPgn(REP, 'black');

  it('lee todas las partidas sin errores', () => {
    expect(errors).toEqual([]);
    expect(games).toBe(2);
  });

  it('une transposiciones en la misma posición', () => {
    const viaE4 = importPgn('1. e4 e5 2. Nf3 Nc6 *', 'black').repertoire!;
    const viaNf3 = importPgn('1. Nf3 Nc6 2. e4 e5 *', 'black').repertoire!;
    const lastE4 = [...viaE4.positions.keys()].at(-1);
    const lastNf3 = [...viaNf3.positions.keys()].at(-1);
    expect(lastE4).toBe(lastNf3);
  });

  it('marca como propias solo las jugadas de negras', () => {
    const all = [...repertoire!.moves.values()].flat();
    expect(all.filter((m) => m.ours).map((m) => m.san).sort()).toEqual(['Bc5', 'Nc6', 'Nc6', 'a6', 'e5', 'e5'].sort());
  });

  it('genera una tarjeta por posición donde me toca mover', () => {
    expect(cardPositions(repertoire!).length).toBe(6);
  });
});

import { detectColor, newMoves } from './repertoire';

describe('detectColor', () => {
  it('propone blancas cuando el rival es quien ramifica', () => {
    expect(detectColor('1. e4 c5 (1... e5 2. Nf3) (1... e6 2. d4) 2. Nf3 *')).toBe('white');
  });
  it('propone negras cuando las blancas ramifican', () => {
    expect(detectColor('1. e4 (1. d4 d5) (1. c4 c5) 1... c5 *')).toBe('black');
  });
  it('no propone nada si no hay variantes', () => {
    expect(detectColor('1. e4 e5 2. Nf3 *')).toBeUndefined();
  });
});

describe('newMoves', () => {
  it('cuenta solo las jugadas que faltan en el repertorio', () => {
    const base = importPgn('1. e4 e5 2. Nf3 Nc6 *', 'black').repertoire!;
    const extra = importPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 (3. Bb5 a6) 3... Bc5 *', 'black').repertoire!;
    expect(newMoves(base, extra).map((m) => m.san).sort()).toEqual(['Bb5', 'Bc4', 'Bc5', 'a6']);
  });
});

describe('boardMove', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  it('crea la jugada con SAN y de quién es', () => {
    const r = boardMove(start, 'e2', 'e4', 'white')!;
    expect(r.move.san).toBe('e4');
    expect(r.move.ours).toBe(true);
    expect(boardMove(start, 'e2', 'e5', 'white')).toBeUndefined();
  });
  it('el enroque arrastrando el rey coincide con el del PGN', () => {
    const rep = importPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O *', 'white').repertoire!;
    const castle = [...rep.moves.values()].flat().find((m) => m.san === 'O-O')!;
    const fen = rep.positions.get(castle.from)!;
    expect(boardMove(fen, 'e1', 'g1', 'white')!.move.uci).toBe(castle.uci);
  });
  it('corona a dama', () => {
    const r = boardMove('8/P6k/8/8/8/8/8/K7 w - - 0 1', 'a7', 'a8', 'white')!;
    expect(r.move.san).toBe('a8=Q');
  });
});

describe('estudios de Lichess', () => {
  const study = [
    '[Event "Mi Najdorf: Inglés 6.Be3"]\n[StudyName "Mi Najdorf"]\n[ChapterName "Inglés 6.Be3"]\n[Orientation "black"]\n\n1. e4 c5 2. Nf3 d6 *\n',
    '[Event "Mi Najdorf: 6.Bg5"]\n[Orientation "black"]\n\n1. e4 c5 2. Nf3 d6 3. d4 *\n',
  ].join('\n');

  it('parte el PGN en capítulos con nombre y orientación', () => {
    const { study: name, chapters } = pgnChapters(study);
    expect(name).toBe('Mi Najdorf');
    expect(chapters.map((c) => c.name)).toEqual(['Inglés 6.Be3', '6.Bg5']);
    expect(chaptersColor(chapters)).toBe('black');
    const rep = importPgn(chapters[1].text, 'black').repertoire!;
    expect(rep.moves.size).toBe(5);
  });

  it('sin cabeceras numera los capítulos y no inventa color', () => {
    const { study: name, chapters } = pgnChapters('1. e4 e5 *\n\n1. d4 d5 *\n');
    expect(name).toBeUndefined();
    expect(chapters.map((c) => c.name)).toEqual(['Capítulo 1', 'Capítulo 2']);
    expect(chaptersColor(chapters)).toBeUndefined();
  });

  it('reconoce enlaces de estudio y de capítulo', () => {
    expect(lichessStudyId('https://lichess.org/study/AbCd1234')).toEqual({ study: 'AbCd1234', chapter: undefined });
    expect(lichessStudyId('lichess.org/study/AbCd1234/XyZ98765#3')).toEqual({ study: 'AbCd1234', chapter: 'XyZ98765' });
    expect(lichessStudyId('https://lichess.org/AbCd1234')).toBeUndefined();
  });
});

describe('repertorios que no empiezan en la posición inicial', () => {
  const FEN = '[FEN "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2"]\n[SetUp "1"]\n\n2. Nf3 Nc6 *';

  it('rechaza un PGN con FEN de otra posición', () => {
    const r = importPgn(FEN, 'white');
    expect(r.badStart).toBe(1);
    expect(r.repertoire).toBeUndefined();
  });

  it('acepta un PGN con la FEN de la posición inicial', () => {
    const ini = '[FEN "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"]\n[SetUp "1"]\n\n1. e4 e5 *';
    const r = importPgn(ini, 'white');
    expect(r.badStart).toBe(0);
    expect(r.repertoire?.moves.size).toBe(2);
  });

  it('en un archivo mezclado, descarta solo las partidas ajenas', () => {
    const r = importPgn(`1. e4 e5 *\n\n${FEN}`, 'white');
    expect(r.badStart).toBe(1);
    expect(r.repertoire?.moves.size).toBe(2);
  });

  it('no deja añadir líneas ajenas a un repertorio existente', () => {
    const base = importPgn('1. e4 e5 *', 'white').repertoire!;
    const r = importPgn(FEN, 'white', base);
    expect(r.badStart).toBe(1);
    expect(r.repertoire!.moves.size).toBe(2);
  });
});

const INICIO = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
const jugar = (epd: string, sans: string[]) => sans.reduce<string | undefined>((e, san) => (e ? epdAfter(e, san) : undefined), epd);

describe('epdAfter', () => {
  it('devuelve la posición tras una jugada legal', () => {
    expect(epdAfter(INICIO, 'e4')).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -');
  });

  it('devuelve undefined si la jugada no es legal o el EPD no es válido', () => {
    expect(epdAfter(INICIO, 'e5')).toBeUndefined();
    expect(epdAfter('no es un epd', 'e4')).toBeUndefined();
  });

  it('la posición de destino de una jugada es la que se abre en el otro repertorio', () => {
    // El enlace «en «nombre»» abre el repertorio en la posición a la que lleva la jugada del rival.
    const base = jugar(INICIO, ['e4', 'e5', 'Nf3', 'Nc6']);
    expect(base).toBeDefined();
    const destino = jugar(INICIO, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']);
    expect(epdAfter(base!, 'Bc4')).toBe(destino);
    expect(epdAfter(base!, 'Ke5')).toBeUndefined();
  });

  it('una transposición llega a la misma posición que el otro orden', () => {
    // Italiana de cuatro caballos: 3.Cc3 Cf6 4.Ac4 y 3.Ac4 Cf6 4.Cc3 dan la misma posición.
    const a = jugar(INICIO, ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6', 'Bc4']);
    const b = jugar(INICIO, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Nc3']);
    expect(a).toBeDefined();
    expect(a).toBe(b);
  });
});
