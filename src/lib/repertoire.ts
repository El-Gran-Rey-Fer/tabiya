// Repertorio como grafo de posiciones.
// Cada posición se identifica por su EPD (FEN sin contadores de jugadas),
// así dos órdenes de jugadas que transponen comparten nodo.

import { makePgn, parsePgn, startingPosition, type Node, type PgnNodeData } from 'chessops/pgn';
import { parseSan, makeSan } from 'chessops/san';
import { makeFen, parseFen } from 'chessops/fen';
import { makeUci, parseUci } from 'chessops/util';
import { Chess, normalizeMove, type Position } from 'chessops/chess';
import type { Color } from 'chessops/types';
import { t } from '../i18n';

export type { Color };

export interface RepMove {
  from: string; // EPD de origen
  to: string; // EPD de destino
  san: string;
  uci: string;
  /** true si la jugada la hace el dueño del repertorio */
  ours: boolean;
  /** Orden entre las jugadas de una misma posición: la de más va primero (la principal). */
  priority?: number;
  /** ⭐ Importante (hereda hacia abajo): se estudia antes y forma el resumen */
  important?: boolean;
  /** Sin estudiar (hereda hacia abajo): se queda en el libro, el estudio no lo pide */
  noStudy?: boolean;
}

export interface Repertoire {
  color: Color;
  root: string;
  /** EPD -> FEN completo (para pintar el tablero) */
  positions: Map<string, string>;
  /** EPD de origen -> jugadas del libro desde esa posición */
  moves: Map<string, RepMove[]>;
}

export const epd = (pos: Position): string => makeFen(pos.toSetup(), { epd: true });

export function emptyRepertoire(color: Color, rootPos: Position): Repertoire {
  const root = epd(rootPos);
  return {
    color,
    root,
    positions: new Map([[root, makeFen(rootPos.toSetup())]]),
    moves: new Map(),
  };
}

function addMove(rep: Repertoire, before: Position, san: string): Position | undefined {
  const move = parseSan(before, san);
  if (!move) return undefined;
  const from = epd(before);
  const canonicalSan = makeSan(before, move);
  const after = before.clone();
  after.play(move);
  const to = epd(after);
  if (!rep.positions.has(to)) rep.positions.set(to, makeFen(after.toSetup()));
  const list = rep.moves.get(from) ?? [];
  if (!list.some((m) => m.to === to)) {
    list.push({ from, to, san: canonicalSan, uci: makeUci(move), ours: before.turn === rep.color });
    rep.moves.set(from, list);
  }
  return after;
}

function walkTree(rep: Repertoire, node: Node<PgnNodeData>, pos: Position, errors: string[]) {
  for (const child of node.children) {
    const after = addMove(rep, pos, child.data.san);
    if (!after) {
      errors.push(t('errores.jugadaIlegal', { san: child.data.san }));
      continue;
    }
    walkTree(rep, child, after, errors);
  }
}

/** Importa uno o varios PGN (con variantes) a un repertorio del color dado. */
export function importPgn(pgn: string, color: Color, into?: Repertoire) {
  const games = parsePgn(pgn);
  const errors: string[] = [];
  let rep = into;
  for (const game of games) {
    const start = startingPosition(game.headers);
    if (start.isErr) {
      errors.push(t('errores.inicioInvalido'));
      continue;
    }
    const pos = start.unwrap();
    if (!rep) rep = emptyRepertoire(color, pos);
    if (!rep.positions.has(epd(pos))) rep.positions.set(epd(pos), makeFen(pos.toSetup()));
    walkTree(rep, game.moves, pos, errors);
  }
  return { repertoire: rep, errors, games: games.length };
}

/** Posiciones donde le toca mover al dueño y el libro tiene respuesta: las futuras tarjetas. */
export function cardPositions(rep: Repertoire): string[] {
  const out: string[] = [];
  for (const [from, list] of rep.moves) if (list.some((m) => m.ours)) out.push(from);
  return out;
}

export type DeviationKind =
  /** En mi turno, el libro tenía jugada y jugué otra */
  | 'mine'
  /** El rival jugó algo que el libro no cubre */
  | 'gap'
  /** Se llegó al final de una línea preparada */
  | 'end';

export interface Deviation {
  kind: DeviationKind;
  /** medio movimiento (1 = primera jugada de blancas) */
  ply: number;
  position: string;
  expected: string[];
  played?: string;
}

/**
 * Recorre la línea principal de una partida contra el repertorio y devuelve
 * el primer punto donde sale del libro. Compara por posición, así que las
 * transposiciones no cuentan como desviación.
 */
export function findDeviation(rep: Repertoire, gamePgn: string): Deviation | undefined {
  const [game] = parsePgn(gamePgn);
  if (!game) return undefined;
  const start = startingPosition(game.headers);
  if (start.isErr) return undefined;
  const pos = start.unwrap();
  let ply = 0;
  for (const data of game.moves.mainline()) {
    ply++;
    const key = epd(pos);
    const book = rep.moves.get(key) ?? [];
    const move = parseSan(pos, data.san);
    if (!move) return undefined;
    const san = makeSan(pos, move);
    const after = pos.clone();
    after.play(move);
    const to = epd(after);
    if (book.length === 0) return { kind: 'end', ply, position: key, expected: [], played: san };
    if (!book.some((m) => m.to === to)) {
      const ours = pos.turn === rep.color;
      return { kind: ours ? 'mine' : 'gap', ply, position: key, expected: book.map((m) => m.san), played: san };
    }
    pos.play(move);
  }
  return undefined;
}

/**
 * Propone el color del repertorio: en un repertorio, el dueño suele tener una
 * sola jugada por posición y el rival varias. Devuelve undefined si no está claro.
 */
export function detectColor(pgn: string): Color | undefined {
  const asWhite = importPgn(pgn, 'white').repertoire;
  if (!asWhite) return undefined;
  const branching = { white: 0, black: 0 };
  for (const [epd, list] of asWhite.moves) {
    if (list.length < 2) continue;
    branching[epd.split(' ')[1] === 'w' ? 'white' : 'black']++;
  }
  if (branching.white === branching.black) return undefined;
  return branching.white < branching.black ? 'white' : 'black';
}

/** Jugadas de `incoming` que no están ya en `base` (misma posición y misma jugada). */
export function newMoves(base: Repertoire, incoming: Repertoire): RepMove[] {
  const out: RepMove[] = [];
  for (const [from, list] of incoming.moves) {
    const have = base.moves.get(from) ?? [];
    for (const m of list) if (!have.some((h) => h.to === m.to)) out.push({ ...m, ours: m.ours });
  }
  return out;
}

/**
 * Jugada hecha en el tablero (casilla de origen y destino) desde una posición.
 * Normaliza el enroque (e1g1 y e1h1 son la misma jugada) y corona a dama si
 * no se indica otra pieza. Devuelve undefined si la jugada no es legal.
 */
export function boardMove(fen: string, orig: string, dest: string, color: Color, promotion = 'q') {
  const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  let move = parseUci(orig + dest);
  if (!move || !('from' in move)) return undefined;
  const piece = pos.board.get(move.from);
  const lastRank = dest[1] === '1' || dest[1] === '8';
  if (piece?.role === 'pawn' && lastRank) move = parseUci(orig + dest + promotion)!;
  move = normalizeMove(pos, move);
  if (!pos.isLegal(move)) return undefined;
  const from = epd(pos);
  const san = makeSan(pos, move);
  const ours = pos.turn === color;
  const after = pos.clone();
  after.play(move);
  const result: { move: RepMove; fen: string } = {
    move: { from, to: epd(after), san, uci: makeUci(move), ours },
    fen: makeFen(after.toSetup()),
  };
  return result;
}

/** Repertorio con jugadas añadidas (sin tocar el original). */
export function withMoves(rep: Repertoire, extra: { move: RepMove; fen: string }[]): Repertoire {
  if (extra.length === 0) return rep;
  const positions = new Map(rep.positions);
  const moves = new Map([...rep.moves].map(([k, v]) => [k, [...v]]));
  for (const { move, fen } of extra) {
    if (!positions.has(move.to)) positions.set(move.to, fen);
    const list = moves.get(move.from) ?? [];
    if (!list.some((m) => m.to === move.to)) list.push(move);
    moves.set(move.from, list);
  }
  return { ...rep, positions, moves };
}

export interface PgnChapter {
  name: string;
  /** Color del capítulo si el PGN lo dice (cabecera Orientation de Lichess) */
  orientation?: Color;
  text: string;
}

/**
 * Parte un PGN en sus capítulos (cada "partida" del archivo). En los estudios
 * de Lichess el nombre viene en ChapterName o en Event ("Estudio: Capítulo").
 */
export function pgnChapters(pgn: string): { study?: string; chapters: PgnChapter[] } {
  const games = parsePgn(pgn);
  let study: string | undefined;
  const chapters = games.map((g, i) => {
    const h = g.headers;
    const event = h.get('Event') ?? '';
    const studyName = h.get('StudyName') ?? (event.includes(': ') ? event.slice(0, event.indexOf(': ')) : undefined);
    if (studyName && !study) study = studyName;
    const chapter = h.get('ChapterName') ?? (event.includes(': ') ? event.slice(event.indexOf(': ') + 2) : undefined);
    const o = h.get('Orientation')?.toLowerCase();
    return {
      name: chapter?.trim() || t('pgn.capitulo', { n: i + 1 }),
      orientation: o === 'white' || o === 'black' ? (o as Color) : undefined,
      text: makePgn(g),
    };
  });
  return { study, chapters };
}

/** Color común de los capítulos si todos lo dicen y coinciden. */
export function chaptersColor(chapters: PgnChapter[]): Color | undefined {
  const set = new Set(chapters.map((c) => c.orientation));
  if (set.size !== 1) return undefined;
  return [...set][0];
}

/** Id del estudio (y capítulo, si lo hay) en un enlace de Lichess. */
export function lichessStudyId(url: string): { study: string; chapter?: string } | undefined {
  const m = url.trim().match(/lichess\.org\/study\/([A-Za-z0-9]{8})(?:\/([A-Za-z0-9]{8}))?/);
  return m ? { study: m[1], chapter: m[2] } : undefined;
}

/**
 * Lo que se va al borrar una jugada: ella y todo lo que solo se alcanza a
 * través de ella. Lo que también se alcanza por otro camino (transposición)
 * se queda.
 */
export function pruneFrom(rep: Repertoire, move: RepMove): RepMove[] {
  const without = (m: RepMove) => m.from === move.from && m.to === move.to;
  // Posiciones a las que se sigue llegando desde el principio sin esa jugada.
  const reach = new Set<string>([rep.root]);
  const stack = [rep.root];
  while (stack.length) {
    const at = stack.pop()!;
    for (const m of rep.moves.get(at) ?? []) {
      if (without(m) || reach.has(m.to)) continue;
      reach.add(m.to);
      stack.push(m.to);
    }
  }
  const out: RepMove[] = [];
  for (const [from, list] of rep.moves) for (const m of list) if (without(m) || !reach.has(from)) out.push(m);
  return out;
}

/** Orden de prioridad para que esta jugada pase a ser la principal de su posición. */
export function promotedPriority(rep: Repertoire, move: RepMove): number {
  const siblings = rep.moves.get(move.from) ?? [];
  return Math.max(0, ...siblings.filter((m) => m.to !== move.to).map((m) => m.priority ?? 0)) + 1;
}
