import { useEffect, useRef } from 'react';
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { Key } from '@lichess-org/chessground/types';
import { parseFen } from 'chessops/fen';
import { Chess } from 'chessops/chess';
import { chessgroundDests } from 'chessops/compat';
import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.brown.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';

interface Props {
  fen: string;
  orientation: 'white' | 'black';
  lastMove?: [string, string];
  onMove?: (orig: string, dest: string) => void;
}

/** Tablero de Lichess (chessground) con jugadas legales calculadas por chessops. */
export function Board({ fen, orientation, lastMove, onMove }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  useEffect(() => {
    if (!el.current) return;
    api.current = Chessground(el.current, {});
    return () => api.current?.destroy();
  }, []);

  useEffect(() => {
    const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    api.current?.set({
      fen,
      orientation,
      turnColor: pos.turn,
      lastMove: lastMove as Key[] | undefined,
      check: pos.isCheck(),
      movable: {
        free: false,
        color: pos.turn,
        dests: chessgroundDests(pos) as Map<Key, Key[]>,
        events: { after: (orig, dest) => onMoveRef.current?.(orig, dest) },
      },
    });
  }, [fen, orientation, lastMove]);

  return <div className="board" ref={el} />;
}
