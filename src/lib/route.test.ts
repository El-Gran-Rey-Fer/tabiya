import { describe, expect, it } from 'vitest';
import vercel from '../../vercel.json';
import { HOME_PATH, parseRoute, pathFor, type Route } from './route';

describe('rutas de la app', () => {
  const casos: [string, Route][] = [
    ['/home', { name: 'home' }],
    ['/repertoires', { name: 'reps' }],
    ['/repertoires/abc-123', { name: 'rep', id: 'abc-123' }],
    ['/repertoires/abc-123/study', { name: 'rep', id: 'abc-123', mode: 'study' }],
    ['/repertoires/abc-123/stats', { name: 'rep', id: 'abc-123', mode: 'stats' }],
    ['/stats', { name: 'stats' }],
    ['/settings', { name: 'settings' }],
    ['/settings/estudio', { name: 'settings', tab: 'estudio' }],
    ['/settings/partidas', { name: 'settings', tab: 'partidas' }],
    ['/settings/cuenta', { name: 'settings', tab: 'cuenta' }],
    ['/get-more', { name: 'get-more' }],
    ['/privacy', { name: 'privacy' }],
    ['/legal', { name: 'legal' }],
    ['/practice/due', { name: 'practice', mode: 'due' }],
    ['/practice/new', { name: 'practice', mode: 'new' }],
  ];

  it.each(casos)('%s es una pantalla y vuelve a su dirección', (path, route) => {
    expect(parseRoute(path)).toEqual(route);
    expect(pathFor(route)).toBe(path);
  });

  it('tolera la barra final', () => {
    expect(parseRoute('/repertoires/')).toEqual({ name: 'reps' });
    expect(parseRoute('/repertoires/abc/study/')).toEqual({ name: 'rep', id: 'abc', mode: 'study' });
  });

  it('la raíz y lo desconocido no son pantalla', () => {
    for (const p of ['/', '/nada', '/repertoires/abc/otra', '/repertoires/abc/study/x', '/practice/otra', '/settings/x', '/settings/estudio/x', '/privacy/x', '/legal/x', '/repertoires/%E0%A4%A'])
      expect(parseRoute(p)).toEqual({ name: 'unknown' });
  });

  it('el id con caracteres raros se codifica y se recupera', () => {
    const route: Route = { name: 'rep', id: 'a b/c' };
    expect(parseRoute(pathFor(route))).toEqual(route);
  });

  it('la pantalla de entrada es Inicio', () => {
    expect(pathFor({ name: 'unknown' })).toBe(HOME_PATH);
    expect(HOME_PATH).toBe('/home');
  });
});

describe('vercel.json: cualquier ruta de la app sirve index.html', () => {
  const regla = new RegExp(`^${vercel.rewrites[0].source.replace(/^\//, '/')}$`);
  it('hay un rewrite a index.html', () => {
    expect(vercel.rewrites).toHaveLength(1);
    expect(vercel.rewrites[0].destination).toBe('/index.html');
  });
  it.each(['/home', '/repertoires', '/repertoires/abc/study', '/settings', '/practice/due'])('%s entra', (p) => expect(regla.test(p)).toBe(true));
  it.each(['/sw.js', '/manifest.webmanifest', '/assets/index-abc.js', '/logo.png', '/version.json'])('%s no entra (archivos con punto)', (p) => expect(regla.test(p)).toBe(false));
});
