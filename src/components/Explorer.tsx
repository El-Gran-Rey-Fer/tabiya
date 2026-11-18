import { useEffect, useMemo, useState } from 'react';
import { Board } from './Board';
import { TreeView } from './TreeView';
import { findDeviation, type Deviation, type Repertoire } from '../lib/repertoire';
import { buildTree } from '../lib/tree';

const KIND_LABEL: Record<Deviation['kind'], string> = {
  mine: 'Me desvié yo',
  gap: 'Hueco en el libro: el rival jugó algo que no tengo',
  end: 'Fin de la línea preparada',
};

const parentId = (id: string) => id.split(' ').slice(0, -1).join(' ');

/** Tablero sincronizado con el árbol del repertorio, y comprobación de una partida. */
export function Explorer({ rep }: { rep: Repertoire }) {
  const tree = useMemo(() => buildTree(rep), [rep]);
  const [current, setCurrent] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [tick, setTick] = useState(0); // recoloca el tablero tras una jugada fuera de libro
  const [gamePgn, setGamePgn] = useState('');
  const [deviation, setDeviation] = useState<Deviation | null | undefined>(undefined);

  const node = tree.byId.get(current) ?? tree.root;
  // En una transposición, la continuación está en el nodo donde se despliega la posición.
  const base = node.transposedTo !== undefined ? tree.byId.get(node.transposedTo)! : node;
  const fen = rep.positions.get(node.epd)!;
  const lastMove = node.move ? ([node.move.uci.slice(0, 2), node.move.uci.slice(2, 4)] as [string, string]) : undefined;

  function select(id: string) {
    setNotice(null);
    setCurrent(id);
  }

  function play(uci: string) {
    const child = base.children.find((c) => c.move!.uci.startsWith(uci));
    if (!child) {
      setNotice('Fuera de libro');
      setTick((t) => t + 1);
      return;
    }
    select(child.id);
  }

  // Flechas del teclado: ← atrás, → adelante si solo hay una continuación.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      if (e.key === 'ArrowLeft' && current) select(parentId(current));
      if (e.key === 'ArrowRight' && base.children.length === 1) select(base.children[0].id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <main>
      <div className="board-wrap">
        <Board key={tick} fen={fen} orientation={rep.color} lastMove={lastMove} onMove={(o, d) => play(o + d)} />
        <div className="nav">
          <button disabled={!current} onClick={() => select('')}>⏮</button>
          <button disabled={!current} onClick={() => select(parentId(current))}>◀</button>
          <button disabled={base.children.length !== 1} onClick={() => select(base.children[0].id)}>▶</button>
          {notice && <span className="error">{notice}</span>}
        </div>
      </div>
      <aside>
        <TreeView tree={tree} current={current} onSelect={select} />

        <details className="check-game">
          <summary>Comprobar una partida</summary>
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
        </details>
      </aside>
    </main>
  );
}
