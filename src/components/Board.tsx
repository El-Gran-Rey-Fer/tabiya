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
  /** false = no se puede mover (p. ej. mientras la app juega sola) */
  interactive?: boolean;
  /** Flechas a dibujar, de casilla a casilla */
  arrows?: { orig: string; dest: string; brush?: 'green' | 'red' | 'blue' }[];
  /** Al cambiar, el tablero vuelve a la posición fen (deshace una jugada rechazada) sin rehacerse */
  reset?: number;
}

/** Tablero de Lichess (chessground) con jugadas legales calculadas por chessops. */
export function Board({ fen, orientation, lastMove, onMove, interactive = true, arrows, reset }: Props) {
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
        color: interactive ? pos.turn : undefined,
        dests: interactive ? (chessgroundDests(pos) as Map<Key, Key[]>) : new Map(),
        events: { after: (orig, dest) => onMoveRef.current?.(orig, dest) },
      },
      drawable: {
        autoShapes: (arrows ?? []).map((a) => ({ orig: a.orig as Key, dest: a.dest as Key, brush: a.brush ?? 'green' })),
      },
    });
  }, [fen, orientation, lastMove, interactive, arrows, reset]);

  return <div className="board" ref={el} />;
}
