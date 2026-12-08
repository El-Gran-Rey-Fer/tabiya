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
import '../board.css';
import { moveSound, play, preloadSounds } from '../lib/sound';

interface Props {
  fen: string;
  orientation: 'white' | 'black';
  lastMove?: [string, string];
  onMove?: (orig: string, dest: string) => void;
  /** false = no se puede mover (p. ej. mientras la app juega sola) */
  interactive?: boolean;
  /** Formas a dibujar: flechas de casilla a casilla, o círculos (sin `dest`) */
  arrows?: { orig: string; dest?: string; brush?: 'green' | 'red' | 'blue' | 'yellow' }[];
  /** Al cambiar, el tablero vuelve a la posición fen (deshace una jugada rechazada) sin rehacerse */
  reset?: number;
  /** Duración de la animación de las piezas (ms); más corta cuando la app juega deprisa */
  animationMs?: number;
  /** Con esta función el tablero no mueve piezas: cada toque en una casilla la llama (edición de notas) */
  onSquareTap?: (sq: string) => void;
  /** Edición de notas: formas editables con el ratón (botón derecho, como en Lichess; el mismo trazo encima lo quita) */
  editShapes?: { orig: string; dest?: string; brush?: 'green' | 'red' | 'blue' | 'yellow' }[];
  onShapes?: (shapes: { orig: string; dest?: string; brush: 'green' | 'red' | 'blue' | 'yellow' }[]) => void;
}

/** Tablero de Lichess (chessground) con jugadas legales calculadas por chessops. */
export function Board({ fen, orientation, lastMove, onMove, interactive = true, arrows, reset, animationMs = 200, onSquareTap, editShapes, onShapes }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const prevFen = useRef<string | null>(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  const onTapRef = useRef(onSquareTap);
  onTapRef.current = onSquareTap;
  const onShapesRef = useRef(onShapes);
  onShapesRef.current = onShapes;
  const tapping = !!onSquareTap;
  // Con el ratón se dibuja con el botón derecho; el toque en una casilla solo cuenta con el dedo.
  const lastPointer = useRef<string>('mouse');

  useEffect(() => {
    const node = el.current;
    if (!node) return;
    preloadSounds();
    // Flechas en los colores de la marca: "green" (la jugada que toca) en azul y
    // "blue" (el desvío hacia lo que toca repasar) en marrón.
    api.current = Chessground(node, {
      drawable: {
        brushes: {
          green: { key: 'g', color: '#1d6f7c', opacity: 1, lineWidth: 11 },
          blue: { key: 'b', color: '#5a3530', opacity: 1, lineWidth: 11 },
          red: { key: 'r', color: '#9c3b32', opacity: 0.9, lineWidth: 10 },
          yellow: { key: 'y', color: '#c9a227', opacity: 0.9, lineWidth: 10 },
        },
      },
    });
    // El tablero guarda dónde está en la pantalla. Si algo de encima cambia de
    // altura y lo empuja, esa medida queda vieja y un toque en e2 cae en e1.
    // Se vuelve a medir justo al tocar, y se redibuja si cambia de tamaño.
    const remeasure = () => api.current?.state.dom.bounds.clear();
    const opts = { capture: true, passive: true } as const;
    node.addEventListener('mousedown', remeasure, opts);
    node.addEventListener('touchstart', remeasure, opts);
    node.addEventListener('pointerdown', remeasure, opts);
    const trackPointer = (e: PointerEvent) => { lastPointer.current = e.pointerType; };
    node.addEventListener('pointerdown', trackPointer, opts);
    const ro = new ResizeObserver(() => api.current?.redrawAll());
    ro.observe(node);
    return () => {
      node.removeEventListener('mousedown', remeasure, opts);
      node.removeEventListener('touchstart', remeasure, opts);
      node.removeEventListener('pointerdown', remeasure, opts);
      node.removeEventListener('pointerdown', trackPointer, opts);
      ro.disconnect();
      api.current?.destroy();
    };
  }, []);

  useEffect(() => {
    const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    // Sonido solo cuando hay una jugada nueva en el tablero (no al redibujar flechas, etc.).
    if (prevFen.current && prevFen.current !== fen && lastMove) play(moveSound(prevFen.current, fen, pos.isCheck(), lastMove));
    prevFen.current = fen;
    api.current?.set({
      animation: { enabled: true, duration: animationMs },
      fen,
      orientation,
      turnColor: pos.turn,
      lastMove: lastMove as Key[] | undefined,
      check: pos.isCheck(),
      // (al editar notas se pueden tocar casillas, pero no mover piezas)
      selectable: { enabled: !tapping },
      events: { select: (sq) => { if (lastPointer.current !== 'mouse') onTapRef.current?.(sq); } },
      movable: {
        free: false,
        color: interactive && !tapping ? pos.turn : undefined,
        dests: interactive && !tapping ? (chessgroundDests(pos) as Map<Key, Key[]>) : new Map(),
        events: { after: (orig, dest) => onMoveRef.current?.(orig, dest) },
      },
      drawable: {
        enabled: true,
        ...(editShapes ? {
          shapes: editShapes.map((a) => (a.dest ? { orig: a.orig as Key, dest: a.dest as Key, brush: a.brush ?? 'green' } : { orig: a.orig as Key, brush: a.brush ?? 'green' })),
          onChange: (shapes: { orig: string; dest?: string; brush?: string }[]) => onShapesRef.current?.(
            shapes.map((x) => ({ orig: x.orig, ...(x.dest && x.dest !== x.orig ? { dest: x.dest } : {}), brush: (x.brush ?? 'green') as 'green' | 'red' | 'blue' | 'yellow' })),
          ),
        } : {}),
        autoShapes: (arrows ?? []).map((a) => (a.dest ? { orig: a.orig as Key, dest: a.dest as Key, brush: a.brush ?? 'green' } : { orig: a.orig as Key, brush: a.brush ?? 'green' })),
      },
    });
  }, [fen, orientation, lastMove, interactive, tapping, editShapes, arrows, reset, animationMs]);

  return <div className="board" ref={el} />;
}
