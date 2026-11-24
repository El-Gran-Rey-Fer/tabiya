import { t } from '../i18n';
// Partidas: separar un PGN en partidas, clasificar el ritmo, saber con qué
// color jugaste, a qué repertorio pertenece cada partida y dónde se salió del libro.

import { makePgn, parsePgn, startingPosition, type Game, type PgnNodeData } from 'chessops/pgn';
import { makeSan, parseSan } from 'chessops/san';
import { epd, type Color, type Repertoire } from './repertoire';
import { makeFen } from 'chessops/fen';
import { makeSquare } from 'chessops/util';
import { castlingSide, type Position } from 'chessops/chess';
import type { Move } from 'chessops/types';

export type Speed = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'correspondence';
export const speedLabel = (s: Speed) => t(`ritmo.${s}`);

export interface ParsedGame {
  pgn: string;
  white: string;
  black: string;
  whiteElo?: number;
  blackElo?: number;
  /** AAAA-MM-DD, si el PGN la trae completa */
  date?: string;
  /** Fecha y hora UTC (Lichess), para ordenar con los repasos */
  playedAt?: string;
  timeControl?: string;
  speed?: Speed;
  result?: string;
  event?: string;
  /** Id en Lichess si la partida viene de allí */
  lichessId?: string;
}

/**
 * Ritmo a partir del TimeControl ("1500+5" = 25 min + 5 s).
 * Partidas presenciales: regla FIDE (base + 60 × incremento): ≤ 10 min blitz,
 * < 60 min rápidas, ≥ 60 min clásicas. Lichess: su regla (base + 40 × incremento).
 */
export function classifySpeed(tc: string | undefined, rules: 'fide' | 'lichess' = 'fide'): Speed | undefined {
  if (!tc || tc === '?' ) return undefined;
  if (tc === '-' || tc.includes('/')) return 'correspondence';
  const m = /^(\d+)(?:\+(\d+))?$/.exec(tc.trim());
  if (!m) return undefined;
  const base = Number(m[1]);
  const inc = Number(m[2] ?? 0);
  if (rules === 'lichess') {
    const t = base + 40 * inc;
    return t < 180 ? 'bullet' : t < 480 ? 'blitz' : t < 1500 ? 'rapid' : 'classical';
  }
  const t = base + 60 * inc;
  return t < 180 ? 'bullet' : t <= 600 ? 'blitz' : t < 3600 ? 'rapid' : 'classical';
}

const num = (s: string | undefined) => (s && /^\d+$/.test(s) ? Number(s) : undefined);

function pgnDate(d: string | undefined): string | undefined {
  const m = d && /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(d);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : undefined;
}

/** Separa un texto PGN en partidas (las que no tengan jugadas se ignoran). */
export function parseGames(text: string): ParsedGame[] {
  const out: ParsedGame[] = [];
  for (const g of parsePgn(text)) {
    if (!g.moves.children.length) continue;
    const h = g.headers;
    const site = h.get('Site') ?? '';
    const lichessId = /lichess\.org\/([A-Za-z0-9]{8})/.exec(site)?.[1];
    const date = pgnDate(h.get('UTCDate') ?? h.get('Date'));
    const time = h.get('UTCTime');
    const tc = h.get('TimeControl');
    out.push({
      pgn: makePgn(g as Game<PgnNodeData>),
      white: (h.get('White') ?? '?').trim(),
      black: (h.get('Black') ?? '?').trim(),
      whiteElo: num(h.get('WhiteElo')),
      blackElo: num(h.get('BlackElo')),
      date,
      playedAt: date && time ? `${date}T${time}Z` : undefined,
      timeControl: tc,
      speed: classifySpeed(tc, lichessId ? 'lichess' : 'fide'),
      result: h.get('Result'),
      event: h.get('Event'),
      lichessId,
    });
  }
  return out;
}

/** Nombres que aparecen en las partidas, con cuántas veces (para elegir cuál eres tú). */
export function playerNames(games: ParsedGame[]): { name: string; count: number }[] {
  const c = new Map<string, number>();
  for (const g of games) for (const n of [g.white, g.black]) if (n && n !== '?') c.set(n, (c.get(n) ?? 0) + 1);
  return [...c.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}

const norm = (s: string) => s.trim().toLowerCase();

/** Con qué color jugaste, según tus nombres o cuentas. undefined = no jugaste tú. */
export function userColor(g: ParsedGame, identities: string[]): Color | undefined {
  const ids = new Set(identities.map(norm));
  if (ids.has(norm(g.white))) return 'white';
  if (ids.has(norm(g.black))) return 'black';
  return undefined;
}

/** "1-0" visto desde tu lado: victoria, tablas o derrota. */
export function outcome(result: string | undefined, color: Color): 'win' | 'draw' | 'loss' | undefined {
  if (result === '1/2-1/2') return 'draw';
  if (result === '1-0') return color === 'white' ? 'win' : 'loss';
  if (result === '0-1') return color === 'black' ? 'win' : 'loss';
  return undefined;
}

export interface GameDeviation {
  /** mine: te saliste tú; gap: se salió el rival (falta en tu libro); end: se acabó tu preparación; inside: la partida acabó dentro del libro */
  kind: 'mine' | 'gap' | 'end' | 'inside';
  ply: number;
  epd: string;
  expected: string[];
  played: string | null;
  /** Jugadas que siguieron el libro antes de salir */
  bookPlies: number;
}

/**
 * Dónde se sale la partida del repertorio. Si el repertorio empieza en otra
 * posición, se busca esa posición en la partida; si no se llega, undefined.
 */
export function deviation(rep: Repertoire, pgn: string): GameDeviation | undefined {
  const [game] = parsePgn(pgn);
  if (!game) return undefined;
  const start = startingPosition(game.headers);
  if (start.isErr) return undefined;
  const pos = start.unwrap();
  let ply = 0;
  let inBook = epd(pos) === rep.root;
  let bookPlies = 0;
  for (const data of game.moves.mainline()) {
    const move = parseSan(pos, data.san);
    if (!move) return undefined;
    ply++;
    if (inBook) {
      const key = epd(pos);
      const book = rep.moves.get(key) ?? [];
      const san = makeSan(pos, move);
      const after = pos.clone();
      after.play(move);
      const to = epd(after);
      if (book.length === 0) return { kind: 'end', ply, epd: key, expected: [], played: san, bookPlies };
      if (!book.some((m) => m.to === to)) {
        return { kind: pos.turn === rep.color ? 'mine' : 'gap', ply, epd: key, expected: book.map((m) => m.san), played: san, bookPlies };
      }
      bookPlies++;
    }
    pos.play(move);
    if (!inBook && epd(pos) === rep.root) inBook = true;
  }
  if (!inBook) return undefined;
  return { kind: 'inside', ply, epd: epd(pos), expected: [], played: null, bookPlies };
}

/**
 * Posición (0 = inicial) con la que se abre el visor: justo antes de la jugada que se salió del libro.
 * Si la partida no se salió (`inside`), la final.
 */
export function viewerPly(d: Pick<GameDeviation, 'kind' | 'ply'>): number {
  return d.kind === 'inside' ? d.ply : Math.max(0, d.ply - 1);
}

/**
 * De tus repertorios de ese color, el que mejor encaja con la partida: el que
 * la sigue durante más jugadas. Cada partida cuenta para un solo repertorio.
 * Si ninguno coincide ni en una jugada, se queda sin repertorio.
 */
export function bestRepertoire<T extends { id: string; rep: Repertoire }>(reps: T[], color: Color, pgn: string) {
  let best: { item: T; dev: GameDeviation } | undefined;
  for (const item of reps) {
    if (item.rep.color !== color) continue;
    const dev = deviation(item.rep, pgn);
    if (!dev || dev.bookPlies === 0) continue;
    if (!best || dev.bookPlies > best.dev.bookPlies) best = { item, dev };
  }
  return best;
}

/** Huella de una partida sin id (PGN subido), para no importarla dos veces. */
export async function fingerprint(g: ParsedGame): Promise<string> {
  const moves = g.pgn.replace(/^\[.*\]\s*$/gm, '').replace(/\s+/g, ' ').trim();
  const data = new TextEncoder().encode([g.date ?? '', g.white, g.black, moves].join('|'));
  const hash = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(hash)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Casillas de una jugada tal como se dibujan: el enroque va a la casilla final del rey (chessops lo da como "rey toma torre"). */
export function moveSquares(pos: Position, move: Move): [string, string] {
  if (!('from' in move)) return [makeSquare(move.to), makeSquare(move.to)];
  const from = makeSquare(move.from);
  const side = castlingSide(pos, move);
  return [from, side ? (side === 'a' ? 'c' : 'g') + from[1] : makeSquare(move.to)];
}

/** La partida jugada a jugada: posición antes de cada jugada (fens[0] = inicio), su SAN y sus casillas. */
export function gameLine(pgn: string): { fens: string[]; sans: string[]; squares: [string, string][] } | undefined {
  const [game] = parsePgn(pgn);
  if (!game) return undefined;
  const start = startingPosition(game.headers);
  if (start.isErr) return undefined;
  const pos = start.unwrap();
  const fens = [makeFen(pos.toSetup())];
  const sans: string[] = [];
  const squares: [string, string][] = [];
  for (const data of game.moves.mainline()) {
    const move = parseSan(pos, data.san);
    if (!move) break;
    sans.push(makeSan(pos, move));
    squares.push(moveSquares(pos, move));
    pos.play(move);
    fens.push(makeFen(pos.toSetup()));
  }
  return { fens, sans, squares };
}
