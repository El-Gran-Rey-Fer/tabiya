import type { CSSProperties } from 'react';
import { SKELETON_PX, type SkeletonKind } from '../lib/statsLayout';

/**
 * Hueco con el alto aproximado que tendrá el contenido ya cargado, para que la pantalla no salte
 * cuando llega. No lleva texto: el aviso de carga para lectores de pantalla es uno solo, en la pantalla.
 */
export function Skeleton({ kind }: { kind: SkeletonKind }) {
  const h = SKELETON_PX[kind];
  return <div className="skeleton" aria-busy="true" style={{ '--sk-h': `${h.wide}px`, '--sk-h-narrow': `${h.narrow}px` } as CSSProperties} />;
}
