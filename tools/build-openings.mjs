// Genera src/data/openings.json a partir de la base de aperturas de Lichess
// (https://github.com/lichess-org/chess-openings, dominio público CC0).
// Uso: node tools/build-openings.mjs <carpeta con a.tsv ... e.tsv>
// Cada posición se guarda por su EPD, igual que en el repertorio, así que
// el nombre sale también cuando se llega por transposición.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parsePgn } from 'chessops/pgn';
import { parseSan } from 'chessops/san';

const dir = process.argv[2];
if (!dir) throw new Error('Falta la carpeta con los .tsv');

const out = {};
for (const f of ['a', 'b', 'c', 'd', 'e']) {
  const lines = readFileSync(join(dir, `${f}.tsv`), 'utf8').trim().split('\n').slice(1);
  for (const line of lines) {
    const [eco, name, pgn] = line.split('\t');
    const pos = Chess.default();
    for (const node of parsePgn(pgn)[0].moves.mainline()) {
      const move = parseSan(pos, node.san);
      if (!move) throw new Error(`Jugada ilegal en ${eco} ${name}: ${node.san}`);
      pos.play(move);
    }
    const epd = makeFen(pos.toSetup(), { epd: true });
    // Si dos líneas llevan a la misma posición, se queda la primera (la más general).
    out[epd] ??= `${eco} ${name}`;
  }
}
writeFileSync(new URL('../src/data/openings.json', import.meta.url), JSON.stringify(out));
console.log(Object.keys(out).length, 'posiciones');
