import { describe, expect, it } from 'vitest';
import vercel from '../../vercel.json';
import { HOME_PATH, parseRoute, pathFor, type Route } from './route';

describe('rutas de la app', () => {
  const casos: [string, Route][] = [
    ['/repertorios', { name: 'reps' }],
    ['/repertorios/abc-123', { name: 'rep', id: 'abc-123' }],
    ['/repertorios/abc-123/estudio', { name: 'rep', id: 'abc-123', mode: 'study' }],
    ['/repertorios/abc-123/estadisticas', { name: 'rep', id: 'abc-123', mode: 'stats' }],
    ['/estadisticas', { name: 'stats' }],
    ['/ajustes', { name: 'settings' }],
    ['/practica/due', { name: 'practice', mode: 'due' }],
    ['/practica/new', { name: 'practice', mode: 'new' }],
  ];

  it.each(casos)('%s es una pantalla y vuelve a su dirección', (path, route) => {
    expect(parseRoute(path)).toEqual(route);
    expect(pathFor(route)).toBe(path);
  });

  it('tolera la barra final', () => {
    expect(parseRoute('/repertorios/')).toEqual({ name: 'reps' });
    expect(parseRoute('/repertorios/abc/estudio/')).toEqual({ name: 'rep', id: 'abc', mode: 'study' });
  });

  it('la raíz y lo desconocido no son pantalla', () => {
    for (const p of ['/', '/nada', '/repertorios/abc/otra', '/repertorios/abc/estudio/x', '/practica/otra', '/ajustes/x', '/repertorios/%E0%A4%A'])
      expect(parseRoute(p)).toEqual({ name: 'unknown' });
  });

  it('el id con caracteres raros se codifica y se recupera', () => {
    const route: Route = { name: 'rep', id: 'a b/c' };
    expect(parseRoute(pathFor(route))).toEqual(route);
  });

  it('la pantalla de entrada es Mis repertorios', () => {
    expect(pathFor({ name: 'unknown' })).toBe(HOME_PATH);
    expect(HOME_PATH).toBe('/repertorios');
  });
});

describe('vercel.json: cualquier ruta de la app sirve index.html', () => {
  const regla = new RegExp(`^${vercel.rewrites[0].source.replace(/^\//, '/')}$`);
  it('hay un rewrite a index.html', () => {
    expect(vercel.rewrites).toHaveLength(1);
    expect(vercel.rewrites[0].destination).toBe('/index.html');
  });
  it.each(['/repertorios', '/repertorios/abc/estudio', '/ajustes', '/practica/due'])('%s entra', (p) => expect(regla.test(p)).toBe(true));
  it.each(['/sw.js', '/manifest.webmanifest', '/assets/index-abc.js', '/logo.png', '/version.json'])('%s no entra (archivos con punto)', (p) => expect(regla.test(p)).toBe(false));
});
