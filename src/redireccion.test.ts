import { describe, expect, it } from 'vitest';
import vercel from '../vercel.json';

describe('redirección del dominio antiguo', () => {
  it('solo hay una regla y es la del dominio antiguo', () => {
    expect(vercel.redirects).toHaveLength(1);
  });

  it('manda el dominio antiguo a www.tabiyachess.org con 308 y conserva la ruta', () => {
    const regla = vercel.redirects[0];
    expect(regla.has).toEqual([{ type: 'host', value: 'tabiya-chess.vercel.app' }]);
    expect(regla.source).toBe('/:path*');
    expect(regla.destination).toBe('https://www.tabiyachess.org/:path*');
    expect(regla.permanent).toBe(true);
  });
});
