import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import vercel from '../vercel.json';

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

describe('redirección por script para la caché del service worker', () => {
  const html = readFileSync('index.html', 'utf8');

  it.each(['tabiya-chess.vercel.app', 'tabiya-rey-fer.vercel.app'])(
    'index.html redirige %s a www.tabiyachess.org conservando ruta, query y hash',
    (host) => {
      expect(html).toContain(`h === '${host}'`);
    },
  );

  it('el script de redirección usa location.replace con ruta, query y hash', () => {
    expect(html).toContain("location.replace('https://www.tabiyachess.org' + location.pathname + location.search + location.hash)");
  });
});
