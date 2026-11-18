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
    const node = el.current;
    if (!node) return;
    api.current = Chessground(node, {});
    // El tablero guarda dónde está en la pantalla. Si algo de encima cambia de
    // altura y lo empuja, esa medida queda vieja y un toque en e2 cae en e1.
    // Se vuelve a medir justo al tocar, y se redibuja si cambia de tamaño.
    const remeasure = () => api.current?.state.dom.bounds.clear();
    const opts = { capture: true, passive: true } as const;
    node.addEventListener('mousedown', remeasure, opts);
    node.addEventListener('touchstart', remeasure, opts);
    node.addEventListener('pointerdown', remeasure, opts);
    const ro = new ResizeObserver(() => api.current?.redrawAll());
    ro.observe(node);
    return () => {
      node.removeEventListener('mousedown', remeasure, opts);
      node.removeEventListener('touchstart', remeasure, opts);
      node.removeEventListener('pointerdown', remeasure, opts);
      ro.disconnect();
      api.current?.destroy();
    };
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
