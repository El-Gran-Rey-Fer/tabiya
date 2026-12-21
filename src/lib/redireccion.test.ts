// Domain redirect: checks that vercel.json has exactly two redirect rules, one for each old domain.
import { describe, expect, it } from 'vitest';
import vercel from '../../vercel.json';

describe('redirección del dominio antiguo', () => {
  it('solo hay dos reglas, una por cada dominio antiguo', () => {
    expect(vercel.redirects).toHaveLength(2);
  });

  it.each(['tabiya-chess.vercel.app', 'tabiya-rey-fer.vercel.app'])(
    'manda %s a www.tabiyachess.org con 308 y conserva la ruta',
    (host) => {
      const regla = vercel.redirects.find((r) => r.has[0].value === host);
      expect(regla).toBeDefined();
      expect(regla?.has).toEqual([{ type: 'host', value: host }]);
      expect(regla?.source).toBe('/:path*');
      expect(regla?.destination).toBe('https://www.tabiyachess.org/:path*');
      expect(regla?.permanent).toBe(true);
    },
  );
});
