import { useState } from 'react';
import { Board } from './Board';
import { findDeviation, type Deviation, type Repertoire } from '../lib/repertoire';

interface Step {
  epd: string;
  lastMove?: [string, string];
  san?: string;
}

const KIND_LABEL: Record<Deviation['kind'], string> = {
  mine: 'Me desvié yo',
  gap: 'Hueco en el libro: el rival jugó algo que no tengo',
  end: 'Fin de la línea preparada',
};

/** Tablero + jugadas del libro + comprobación de una partida. */
export function Explorer({ rep }: { rep: Repertoire }) {
  const [path, setPath] = useState<Step[]>([{ epd: rep.root }]);
  const [notice, setNotice] = useState<string | null>(null);
  const [tick, setTick] = useState(0); // recoloca el tablero tras una jugada fuera de libro
  const [gamePgn, setGamePgn] = useState('');
  const [deviation, setDeviation] = useState<Deviation | null | undefined>(undefined);

  const current = path.at(-1)!;
  const fen = rep.positions.get(current.epd)!;
  const bookMoves = rep.moves.get(current.epd) ?? [];

  function play(uci: string) {
    const move = bookMoves.find((m) => m.uci.startsWith(uci));
    if (!move) {
      setNotice('Fuera de libro');
      setTick((t) => t + 1);
      return;
    }
    setNotice(null);
    setPath((p) => [...p, { epd: move.to, san: move.san, lastMove: [move.uci.slice(0, 2), move.uci.slice(2, 4)] }]);
  }

  return (
    <main>
      <div className="board-wrap">
        <Board key={tick} fen={fen} orientation={rep.color} lastMove={current.lastMove} onMove={(o, d) => play(o + d)} />
      </div>
      <aside>
        <div className="line">{path.slice(1).map((s) => s.san).join(' ') || 'Posición inicial'}</div>
        <div className="nav">
          <button disabled={path.length < 2} onClick={() => setPath((p) => p.slice(0, -1))}>Atrás</button>
          <button disabled={path.length < 2} onClick={() => setPath((p) => p.slice(0, 1))}>Inicio</button>
        </div>
        {notice && <div className="error">{notice}</div>}
        <h3>Jugadas del libro</h3>
        {bookMoves.length === 0 ? (
          <p className="muted">Final de la línea</p>
        ) : (
          <ul className="moves">
            {bookMoves.map((m) => (
              <li key={m.uci}>
                <button className={m.ours ? 'ours' : ''} onClick={() => play(m.uci)}>{m.san}</button>
              </li>
            ))}
          </ul>
        )}

        <h3>Comprobar una partida</h3>
        <textarea rows={4} placeholder="Pega aquí el PGN de una partida" value={gamePgn} onChange={(e) => setGamePgn(e.target.value)} />
        <button onClick={() => setDeviation(findDeviation(rep, gamePgn) ?? null)}>Analizar</button>
        {deviation === null && <p className="muted">La partida no sale del libro.</p>}
        {deviation && (
          <p>
            <strong>{KIND_LABEL[deviation.kind]}</strong> en la jugada {Math.ceil(deviation.ply / 2)}
            {deviation.ply % 2 ? '.' : '...'} {deviation.played}
            {deviation.expected.length > 0 && <> (libro: {deviation.expected.join(', ')})</>}
          </p>
        )}
      </aside>
    </main>
  );
}
