// Repertorio como grafo de posiciones.
// Cada posición se identifica por su EPD (FEN sin contadores de jugadas),
// así dos órdenes de jugadas que transponen comparten nodo.

import { makePgn, parseComment, parsePgn, startingPosition, type Node, type PgnNodeData } from 'chessops/pgn';
import { parseSan, makeSan } from 'chessops/san';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSquare, makeUci, parseUci } from 'chessops/util';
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

/** Forma dibujada en una nota: flecha (con `dest`) o círculo (sin `dest`). */
export interface NoteShape {
  orig: string;
  dest?: string;
  brush: 'green' | 'red' | 'blue' | 'yellow';
}

/** Nota del plan de una posición: texto y formas dibujadas (puede haber solo una de las dos cosas). */
export interface PositionNote {
  text: string;
  shapes: NoteShape[];
}

export interface Repertoire {
  color: Color;
  root: string;
  /** EPD -> FEN completo (para pintar el tablero) */
  positions: Map<string, string>;
  /** EPD de origen -> jugadas del libro desde esa posición */
  moves: Map<string, RepMove[]>;
  /** EPD -> nota del plan de esa posición (en este repertorio) */
  notes?: Map<string, PositionNote>;
  /** EPD -> nombre de la rama que empieza (o sigue) en esa posición, en este repertorio */
  names?: Map<string, string>;
}

/**
 * Nombre de la rama de una posición: el de la posición más profunda del camino que tenga uno.
 * `path` son los EPD desde la raíz hasta la posición (incluida).
 */
export function branchChainFor(rep: Repertoire, path: string[]): string[] {
  const chain: string[] = [];
  if (!rep.names) return chain;
  for (const e of path) {
    const name = rep.names.get(e);
    if (name && chain[chain.length - 1] !== name) chain.push(name);
  }
  return chain;
}

export function branchNameFor(rep: Repertoire, path: string[]): string | undefined {
  return branchChainFor(rep, path).pop();
}

export const epd = (pos: Position): string => makeFen(pos.toSetup(), { epd: true });

/** EPD de la posición tras jugar `san` desde `epdStr`; undefined si el EPD o la jugada no son válidos. */
export function epdAfter(epdStr: string, san: string): string | undefined {
  const setup = parseFen(epdStr);
  if (setup.isErr) return undefined;
  const pos = Chess.fromSetup(setup.unwrap());
  if (pos.isErr) return undefined;
  const p = pos.unwrap();
  const move = parseSan(p, san);
  if (!move) return undefined;
  p.play(move);
  return epd(p);
}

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

const shapeKey = (s: NoteShape) => `${s.brush}:${s.orig}:${s.dest ?? ''}`;

/** Une dos notas sin perder nada: textos separados por una línea en blanco (salvo que sean iguales) y formas sin repetir. */
export function mergeNotes(base: PositionNote | undefined, extra: PositionNote): PositionNote {
  if (!base) return { text: extra.text, shapes: mergeShapes([], extra.shapes) };
  const text = !extra.text || base.text === extra.text ? base.text : base.text ? `${base.text}\n\n${extra.text}` : extra.text;
  return { text, shapes: mergeShapes(base.shapes, extra.shapes) };
}

function mergeShapes(base: NoteShape[], extra: NoteShape[]): NoteShape[] {
  const seen = new Set(base.map(shapeKey));
  const out = [...base];
  for (const s of extra) {
    if (seen.has(shapeKey(s))) continue;
    seen.add(shapeKey(s));
    out.push(s);
  }
  return out;
}

/** Nota de un PGN: el texto y las formas de los comentarios; el resto de etiquetas ([%clk], [%eval]...) se descarta. */
function noteFromComments(comments: string[] | undefined): PositionNote | undefined {
  if (!comments?.length) return undefined;
  const texts: string[] = [];
  const shapes: NoteShape[] = [];
  for (const c of comments) {
    const parsed = parseComment(c);
    const text = parsed.text.replace(/[ \t]{2,}/g, ' ').trim();
    if (text) texts.push(text);
    for (const s of parsed.shapes) {
      if (!s) continue;
      shapes.push(s.from === s.to ? { orig: makeSquare(s.from), brush: s.color } : { orig: makeSquare(s.from), dest: makeSquare(s.to), brush: s.color });
    }
  }
  const note = { text: texts.join('\n\n'), shapes: mergeShapes([], shapes) };
  return note.text || note.shapes.length ? note : undefined;
}

function addNote(rep: Repertoire, at: string, comments: string[] | undefined) {
  const note = noteFromComments(comments);
  if (!note) return;
  if (!rep.notes) rep.notes = new Map();
  rep.notes.set(at, mergeNotes(rep.notes.get(at), note));
}

function walkTree(rep: Repertoire, node: Node<PgnNodeData>, pos: Position, errors: string[]) {
  for (const child of node.children) {
    const after = addMove(rep, pos, child.data.san);
    if (!after) {
      errors.push(t('errores.jugadaIlegal', { san: child.data.san }));
      continue;
    }
    // El comentario tras una jugada es la nota de la posición a la que lleva.
    addNote(rep, epd(after), child.data.comments);
    walkTree(rep, child, after, errors);
  }
}

/** EPD de la posición inicial del ajedrez: todo repertorio debe empezar aquí. */
export const INITIAL_EPD = epd(Chess.default());

/** Importa uno o varios PGN (con variantes) a un repertorio del color dado. */
export function importPgn(pgn: string, color: Color, into?: Repertoire) {
  const games = parsePgn(pgn);
  const errors: string[] = [];
  /** Partidas que no empiezan en la posición inicial: no se admiten. */
  let badStart = 0;
  let rep = into;
  for (const game of games) {
    const start = startingPosition(game.headers);
    if (start.isErr) {
      errors.push(t('errores.inicioInvalido'));
      continue;
    }
    const pos = start.unwrap();
    if (epd(pos) !== INITIAL_EPD) {
      badStart++;
      continue;
    }
    if (!rep) rep = emptyRepertoire(color, pos);
    if (!rep.positions.has(epd(pos))) rep.positions.set(epd(pos), makeFen(pos.toSetup()));
    addNote(rep, epd(pos), game.comments);
    walkTree(rep, game.moves, pos, errors);
  }
  return { repertoire: rep, errors, games: games.length, badStart };
}

/** Posiciones donde le toca mover al dueño y el libro tiene respuesta: las futuras tarjetas. */
export function cardPositions(rep: Repertoire): string[] {
  const out: string[] = [];
  for (const [from, list] of rep.moves) if (list.some((m) => m.ours)) out.push(from);
  return out;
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

/** Notas de `incoming` en posiciones donde `base` aún no tiene nota (nunca se pisa una nota existente). */
export function newNotes(base: Repertoire, incoming: Repertoire): Map<string, PositionNote> {
  const out = new Map<string, PositionNote>();
  for (const [at, note] of incoming.notes ?? []) if (!base.notes?.has(at)) out.set(at, note);
  return out;
}

/** ¿Tiene sentido añadir el PGN? Sí si trae jugadas nuevas o notas nuevas. */
export const shouldAddPgn = (freshMoves: number, freshNotes: number): boolean => freshMoves > 0 || freshNotes > 0;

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
