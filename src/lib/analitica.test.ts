import { describe, expect, it } from 'vitest';
import { rutaParaAnalitica, urlParaAnalitica } from './analitica';

describe('ruta enviada a la analítica', () => {
  it.each([
    ['/home', '/home'],
    ['/repertoires', '/repertoires'],
    ['/repertoires/', '/repertoires'],
    ['/repertoires/abc-123', '/repertoires/:id'],
    ['/repertoires/abc-123/study', '/repertoires/:id/study'],
    ['/repertoires/abc-123/stats', '/repertoires/:id/stats'],
    ['/repertoires/Mi%20repertorio%20secreto', '/repertoires/:id'],
    ['/stats', '/stats'],
    ['/settings', '/settings'],
    ['/privacy', '/privacy'],
    ['/legal', '/legal'],
    ['/practice/due', '/practice/due'],
    ['/practice/new', '/practice/new'],
    ['/', '/desconocida'],
    ['/algo/raro/de/mas', '/desconocida'],
    ['/repertoires/%E0%A4%A', '/desconocida'],
  ])('%s se envía como %s', (entrada, esperada) => {
    expect(rutaParaAnalitica(entrada)).toBe(esperada);
  });

  it('nunca deja salir el id del repertorio', () => {
    expect(rutaParaAnalitica('/repertoires/mi-id-privado/study')).not.toContain('mi-id-privado');
  });

  it('la URL enviada es absoluta (https) y no contiene el id', () => {
    const url = urlParaAnalitica('/repertoires/mi-id-privado/study?x=1', 'https://tabiya.test');
    expect(url).toMatch(/^https:\/\//);
    expect(url).toBe('https://tabiya.test/repertoires/:id/study');
    expect(url).not.toContain('mi-id-privado');
  });
});
