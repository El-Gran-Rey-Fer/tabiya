import { t } from '../i18n';
// Partidas: separar un PGN en partidas, clasificar el ritmo, saber con qué
// color jugaste y recorrer cada partida posición a posición. Dónde se sale una partida del libro
// lo calcula el servidor (game_exits), con las posiciones que se guardan de cada partida.

import { makePgn, parsePgn, startingPosition, type Game, type PgnNodeData } from 'chessops/pgn';
import { makeSan, parseSan } from 'chessops/san';
import { epd, type Color } from './repertoire';
import { makeFen } from 'chessops/fen';
import { makeSquare } from 'chessops/util';
import { castlingSide, Chess, type Position } from 'chessops/chess';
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

/** Tu Elo y el del rival en esa partida, según con qué color jugaste. null si la partida no lo trae. */
export function eloPair(g: Pick<ParsedGame, 'whiteElo' | 'blackElo'>, color: Color): { user: number | null; opponent: number | null } {
  const [u, o] = color === 'white' ? [g.whiteElo, g.blackElo] : [g.blackElo, g.whiteElo];
  return { user: u ?? null, opponent: o ?? null };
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
 * Posición (0 = inicial) con la que se abre el visor: justo antes de la jugada que se salió del libro.
 * Si la partida no se salió (`inside`), la final.
 */
export function viewerPly(d: Pick<GameDeviation, 'kind' | 'ply'>): number {
  return d.kind === 'inside' ? d.ply : Math.max(0, d.ply - 1);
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

/**
 * Las posiciones de una partida, para guardarlas y que el servidor calcule dónde sale del libro.
 * epds[0] es la inicial y epds[k] la posición tras la jugada k; sans[k - 1] es esa jugada (SAN canónico),
 * así que sans.length = epds.length - 1. Si una jugada es ilegal o el PGN no se puede leer, devuelve la
 * parte válida con complete = false (siempre al menos la posición inicial: nunca queda una partida sin fila).
 */
export function gamePositions(pgn: string): { epds: string[]; sans: string[]; complete: boolean } {
  const standard = () => Chess.default();
  let game: Game<PgnNodeData> | undefined;
  try { [game] = parsePgn(pgn); } catch { game = undefined; }
  if (!game) return { epds: [epd(standard())], sans: [], complete: false };
  const start = startingPosition(game.headers);
  const pos = start.isErr ? standard() : start.unwrap();
  const epds = [epd(pos)];
  const sans: string[] = [];
  if (start.isErr) return { epds, sans, complete: false };
  for (const data of game.moves.mainline()) {
    const move = parseSan(pos, data.san);
    if (!move) return { epds, sans, complete: false };
    sans.push(makeSan(pos, move));
    pos.play(move);
    epds.push(epd(pos));
  }
  return { epds, sans, complete: true };
}
