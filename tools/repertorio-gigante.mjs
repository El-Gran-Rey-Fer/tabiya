// Genera el SQL de un repertorio gigante de PRUEBA para staging (nunca producción).
// Uso: node tools/repertorio-gigante.mjs <correo> > semilla.sql
// Todas las jugadas son legales (chessops). El resultado es siempre el mismo (semilla fija).
// Reejecutable: borra antes el repertorio de prueba de esa cuenta y lo vuelve a crear.
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';

// JUGADAS=0: solo quita el repertorio de prueba de esa cuenta.
const OBJETIVO = Number(process.env.JUGADAS ?? 3000);
const SOLO_QUITAR = OBJETIVO === 0;
const NOMBRE = OBJETIVO >= 10000 ? 'Gigante (prueba de rendimiento)' : 'Grande (prueba, unas 3000 jugadas)';
const correo = process.argv[2];
if (!correo || !/^[^\s'";]+@[^\s'";]+$/.test(correo)) {
  console.error('Falta el correo (o no es válido).');
  process.exit(1);
}

// Generador pseudoaleatorio con semilla fija.
let s = 0x9e3779b9;
const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

const epd = (pos) => makeFen(pos.toSetup(), { epd: true });
const q = (t) => `'${String(t).replaceAll("'", "''")}'`;

// Jugadas legales de una posición, con preferencia por las "sensatas" (peones centrales y piezas
// ligeras primero) para que haya más trasposiciones y menos disparates.
function legales(pos) {
  const out = [];
  for (const [from, tos] of pos.allDests()) {
    for (const to of tos) {
      const pieza = pos.board.get(from);
      const promos = pieza.role === 'pawn' && (to < 8 || to > 55) ? ['queen', 'knight'] : [undefined];
      for (const promotion of promos) out.push({ from, to, promotion });
    }
  }
  return out;
}
function peso(pos, m) {
  const p = pos.board.get(m.from);
  const captura = pos.board.has(m.to) ? 2 : 0;
  const base = { pawn: 3, knight: 3, bishop: 3, queen: 1, rook: 2, king: 1 }[p.role];
  const centro = [27, 28, 35, 36, 26, 29, 34, 37].includes(m.to) ? 3 : 0;
  return base + captura + centro + rnd() * 2;
}
function elegir(pos, n) {
  return legales(pos).map((m) => [peso(pos, m), m]).sort((a, b) => b[0] - a[0]).slice(0, n).map((x) => x[1]);
}

if (SOLO_QUITAR) {
  console.log(`begin;\nselect id as uid from auth.users where email = ${q(correo)} \\gset\n\\if :{?uid}\ndelete from public.repertoires where owner_id = :'uid' and name in ('Gigante (prueba de rendimiento)', 'Grande (prueba, unas 3000 jugadas)');\ndelete from public.games where user_id = :'uid' and source = 'pgn' and source_id like 'gigante-%';\n\\endif\ncommit;`);
  process.exit(0);
}
const nodos = new Map(); // epd -> { pos, ply }
const aristas = new Map(); // `${from}|${uci}` -> fila
const inicio = Chess.default();
const raiz = epd(inicio);
nodos.set(raiz, { pos: inicio, ply: 0 });

function anadir(posAntes, move, ply) {
  const from = epd(posAntes);
  const uci = makeUci(move);
  const k = `${from}|${uci}`;
  if (aristas.has(k)) return aristas.get(k);
  const san = makeSan(posAntes, move);
  const despues = posAntes.clone();
  despues.play(move);
  const to = epd(despues);
  const ours = posAntes.turn === 'white'; // el repertorio es de blancas
  const fila = { from, uci, san, to, ours, priority: 0, important: false };
  aristas.set(k, fila);
  if (!nodos.has(to)) nodos.set(to, { pos: despues, ply: ply + 1 });
  return fila;
}

// Expansión por anchura: nuestras jugadas, 1 (a veces 2); las del rival, de 1 a 6 (a veces 9).
// Cerca de la salida se abre mucho; más profundo, se estrecha. Una de cada 12 posiciones del rival
// sigue sola hasta muy profundo (ramas largas).
let cola = [raiz];
const profundoMax = 70;
while (cola.length && aristas.size < OBJETIVO) {
  const siguiente = [];
  for (const e of shuffle(cola)) {
    if (aristas.size >= OBJETIVO) break;
    const { pos, ply } = nodos.get(e);
    if (pos.isEnd() || ply >= profundoMax) continue;
    const nuestro = pos.turn === 'white';
    let n;
    if (nuestro) n = ply < 12 && rnd() < 0.15 ? 2 : 1;
    else n = ply < 8 ? 3 + Math.floor(rnd() * 4) : rnd() < 0.04 ? 9 : 1 + Math.floor(rnd() * (ply < 24 ? 3 : 2));
    if (ply > 30 && !nuestro && rnd() < 0.8) n = 0; // se acaban muchas líneas
    const elegidas = elegir(pos, Math.max(n, 0));
    elegidas.forEach((m, i) => {
      const fila = anadir(pos, m, ply);
      if (i === 0 && nuestro) fila.priority = 1;
      if (rnd() < 0.01) fila.important = true;
      if (!siguiente.includes(fila.to)) siguiente.push(fila.to);
    });
  }
  cola = siguiente;
}
// Si la anchura se agotó antes del objetivo, se alargan líneas sueltas hasta llegar.
while (aristas.size < OBJETIVO) {
  const e = pick([...nodos.keys()]);
  const { pos, ply } = nodos.get(e);
  if (pos.isEnd() || ply >= 90) continue;
  const [m] = elegir(pos, 1);
  if (m) anadir(pos, m, ply);
}

// Trasposiciones: de una secuencia a,b,c,d se prueba c,b,a,d... (dos órdenes que llegan a la misma posición).
const porOrigen = new Map();
for (const a of aristas.values()) { if (!porOrigen.has(a.from)) porOrigen.set(a.from, []); porOrigen.get(a.from).push(a); }
let trasp = 0;
const jugar = (pos, ms) => {
  const p = pos.clone();
  const pasos = [];
  for (const mv of ms) {
    if (!p.isLegal(mv)) return null;
    pasos.push([p.clone(), mv]);
    p.play(mv);
  }
  return { fin: epd(p), pasos };
};
const candidatos = [...nodos.entries()].filter(([, v]) => v.ply <= 20 && v.pos.turn === 'white').map(([e]) => e);
for (let intento = 0; intento < 20000 && trasp < Math.round(OBJETIVO / 60); intento++) {
  const { pos, ply } = nodos.get(pick(candidatos));
  const W = elegir(pos, 6);
  const x = pick(W), y = pick(W);
  if (x === y) continue;
  const tras = pos.clone();
  tras.play(x);
  const u = pick(elegir(tras, 4));
  if (!u) continue;
  // Orden 1: x u y v. Orden 2: y u x v. Deben acabar en la misma posición.
  const mid = pos.clone();
  if (!mid.isLegal(x)) continue;
  mid.play(x);
  if (!mid.isLegal(u)) continue;
  mid.play(u);
  if (!mid.isLegal(y)) continue;
  mid.play(y);
  const v = pick(elegir(mid, 3));
  if (!v) continue;
  const y1 = y;
  const A = jugar(pos, [x, u, y1, v]);
  const B = jugar(pos, [y1, u, x, v]);
  if (!A || !B || A.fin !== B.fin) continue;
  const antes = aristas.size;
  for (const r of [A, B]) r.pasos.forEach(([p, mv], i) => anadir(p, mv, ply + i));
  if (aristas.size > antes) trasp++;
}

// Notas: texto en ~2000 posiciones y flechas en la mitad.
const notas = [];
const claves = shuffle([...nodos.keys()]).slice(0, Math.round(OBJETIVO / 12));
const frases = ['Plan principal: desarrollar rápido y enrocar.', 'Cuidado con la trampa en esta línea.', 'Aquí el rival suele jugar la mala.', 'Repasar esta posición antes del torneo.', 'Idea típica: cambiar el alfil por el caballo.', 'Línea poco habitual, pero hay que conocerla.'];
const colores = ['green', 'red', 'blue', 'yellow'];
const casilla = (i) => 'abcdefgh'[i % 8] + (Math.floor(i / 8) + 1);
for (const e of claves) {
  const formas = rnd() < 0.5 ? [{ orig: casilla(Math.floor(rnd() * 64)), dest: casilla(Math.floor(rnd() * 64)), brush: pick(colores) }, { orig: casilla(Math.floor(rnd() * 64)), brush: pick(colores) }] : [];
  notas.push({ e, texto: pick(frases), formas });
}

// Partidas: recorridos al azar por el repertorio que se salen del libro hacia el final.
const partidas = [];
// Por defecto sin partidas: la cuenta de pruebas de CI no tiene y las pruebas de Estadísticas lo suponen.
const NUM_PARTIDAS = Number(process.env.PARTIDAS ?? 0);
for (let g = 0; g < NUM_PARTIDAS; g++) {
  let e = raiz;
  let pos = Chess.default();
  const sans = [];
  while (sans.length < 80) {
    const h = porOrigen.get(e);
    if (!h || (sans.length > 14 && rnd() < 0.12)) break;
    const a = pick(h);
    sans.push(a.san);
    pos.play(parseUci(a.uci));
    e = a.to;
  }
  // Unas jugadas fuera del libro.
  for (let i = 0; i < 6 && !pos.isEnd(); i++) {
    const [m] = shuffle(elegir(pos, 5));
    sans.push(makeSan(pos, m));
    pos.play(m);
  }
  const pgn = sans.map((x, i) => (i % 2 === 0 ? `${i / 2 + 1}. ` : '') + x).join(' ');
  partidas.push({ pgn, i: g });
}

// ---------------------------------------------------------------- SQL
const out = [];
out.push('-- Semilla de prueba (staging). Generada por tools/repertorio-gigante.mjs');
out.push('begin;');
out.push(`select id as uid from auth.users where email = ${q(correo)} \\gset`);
out.push(`\\if :{?uid}\n\\else\n\\echo 'No hay ninguna cuenta con ese correo en staging'\n\\quit 1\n\\endif`);
out.push(`delete from public.repertoires where owner_id = :'uid' and name in (${q(NOMBRE)}, 'Gigante (prueba de rendimiento)');`);
out.push(`delete from public.games where user_id = :'uid' and source = 'pgn' and source_id like 'gigante-%';`);
out.push(`insert into public.repertoires (owner_id, name, color, description, root_epd) values (:'uid', ${q(NOMBRE)}, 'white', 'Repertorio sintetico enorme solo para probar rendimiento. No es real.', ${q(raiz)}) returning id as rid \\gset`);
const filas = [...aristas.values()];
for (let i = 0; i < filas.length; i += 1000) {
  const trozo = filas.slice(i, i + 1000).map((a) => `(:'rid', ${q(a.from)}, ${q(a.uci)}, ${q(a.san)}, ${q(a.to)}, ${a.ours}, ${a.priority}, ${a.important})`);
  out.push(`insert into public.repertoire_moves (repertoire_id, from_epd, uci, san, to_epd, ours, priority, important) values\n${trozo.join(',\n')}\non conflict do nothing;`);
}
for (let i = 0; i < notas.length; i += 500) {
  const trozo = notas.slice(i, i + 500).map((n) => `(:'rid', ${q(n.e)}, ${q(n.texto)}, ${q(JSON.stringify(n.formas))}::jsonb)`);
  out.push(`insert into public.position_notes (repertoire_id, epd, comment, shapes) values\n${trozo.join(',\n')}\non conflict do nothing;`);
}
if (partidas.length) {
const trozoP = partidas.map((p) => `(:'uid', ${q(`[Event "Partida de prueba ${p.i + 1}"]\n[Result "*"]\n\n${p.pgn} *`)}, current_date - ${p.i}, 'pgn', ${q(`gigante-${p.i}`)}, 'white')`);
out.push(`insert into public.games (user_id, pgn, played_at, source, source_id, user_color) values\n${trozoP.join(',\n')}\non conflict do nothing;`);
}
out.push('commit;');
process.stdout.write(out.join('\n') + '\n');
console.error(`Jugadas: ${aristas.size}, posiciones: ${nodos.size}, trasposiciones nuevas: ${trasp}, notas: ${notas.length}, partidas: ${partidas.length}`);
