import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Icon } from './Icon';
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import { parseFen } from 'chessops/fen';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { makeSquare } from 'chessops/util';
import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.brown.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import '../board.css';

/** Flecha de una jugada (en SAN) en esa posición: verde lo del libro, rojo lo que se jugó. */
export interface MiniArrow { san: string; brush: 'green' | 'red' }

function shapesOf(fen: string, arrows: MiniArrow[] = []): DrawShape[] {
  const setup = parseFen(fen);
  if (setup.isErr) return [];
  const pos = Chess.fromSetup(setup.value);
  if (pos.isErr) return [];
  const out: DrawShape[] = [];
  for (const a of arrows) {
    const m = parseSan(pos.value, a.san);
    if (m && 'from' in m) out.push({ orig: makeSquare(m.from) as Key, dest: makeSquare(m.to) as Key, brush: a.brush });
  }
  return out;
}

export interface StaticShape { orig: string; dest: string; brush: 'green' | 'red' }

/** Un tablero fijo (sin mover) del tamaño de su caja. Con animationMs, las piezas se deslizan al cambiar de posición. */
export function StaticBoard({ fen, orientation, arrows, animationMs = 0, lastMove, shapes }: {
  fen: string; orientation: 'white' | 'black'; arrows?: MiniArrow[];
  animationMs?: number; lastMove?: [string, string]; shapes?: StaticShape[];
}) {
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  useEffect(() => {
    if (!el.current) return;
    api.current = Chessground(el.current, {
      viewOnly: true, coordinates: false, animation: { enabled: animationMs > 0, duration: animationMs },
      drawable: { enabled: false, visible: true, brushes: {
        green: { key: 'g', color: '#1d6f7c', opacity: 1, lineWidth: 12 },
        red: { key: 'r', color: '#9c3b32', opacity: 0.9, lineWidth: 12 },
      } as never },
    });
    return () => api.current?.destroy();
  }, []);
  useEffect(() => {
    api.current?.set({ fen, orientation, lastMove: lastMove as Key[] | undefined });
    const extra: DrawShape[] = (shapes ?? []).map((x) => ({ orig: x.orig as Key, dest: x.dest as Key, brush: x.brush }));
    api.current?.setAutoShapes([...shapesOf(fen, arrows), ...extra]);
  }, [fen, orientation, arrows, lastMove, shapes]);
  return <div ref={el} className="cg-wrap" />;
}

/**
 * Tablero pequeño de la posición de la que habla una estadística. Al pasar el
 * ratón se amplía al lado; en el móvil, al tocarlo se abre grande en el centro.
 */
export function MiniBoard({ fen, orientation, arrows, label }: { fen: string; orientation: 'white' | 'black'; arrows?: MiniArrow[]; label?: string }) {
  const { t } = useTranslation();
  const box = useRef<HTMLButtonElement>(null);
  const [big, setBig] = useState<{ mode: 'hover' | 'tap'; x: number; y: number } | null>(null);
  const hoverable = typeof window !== 'undefined' && window.matchMedia?.('(hover: hover)').matches;
  useEffect(() => {
    if (big?.mode !== 'tap') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setBig(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [big]);
  const place = () => {
    const r = box.current!.getBoundingClientRect();
    const size = 260;
    const x = r.right + 12 + size > window.innerWidth ? Math.max(8, r.left - 12 - size) : r.right + 12;
    const y = Math.min(Math.max(8, r.top + r.height / 2 - size / 2), window.innerHeight - size - 8);
    return { x, y };
  };
  return (
    <>
      <button ref={box} type="button" className="mini-board" aria-label={label}
        onMouseEnter={() => { if (hoverable) setBig({ mode: 'hover', ...place() }); }}
        onMouseLeave={() => { if (big?.mode === 'hover') setBig(null); }}
        onClick={() => setBig({ mode: 'tap', x: 0, y: 0 })}>
        <StaticBoard fen={fen} orientation={orientation} arrows={arrows} />
      </button>
      {big && createPortal(big.mode === 'hover'
        ? <div className="mini-board-pop" style={{ left: big.x, top: big.y }}><StaticBoard fen={fen} orientation={orientation} arrows={arrows} /></div>
        : (
          <div className="mini-board-overlay" role="dialog" aria-modal="true" onClick={() => setBig(null)}>
            <div className="mini-board-big-wrap">
              <button type="button" className="mini-board-close" aria-label={t('comun.cerrar')} onClick={() => setBig(null)}><Icon name="close" /></button>
              <div className="mini-board-big"><StaticBoard fen={fen} orientation={orientation} arrows={arrows} /></div>
            </div>
          </div>
        ), document.body)}
    </>
  );
}
