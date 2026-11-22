import { describe, expect, it } from 'vitest';
import es from './es.json';
import { fecha, t } from '.';

type Tree = { [k: string]: string | Tree };
const leaves = (o: Tree, p = ''): [string, string][] =>
  Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [[p + k, v] as [string, string]] : leaves(v, `${p}${k}.`)));

describe('diccionario', () => {
  const all = leaves(es as Tree);

  it('no tiene textos vacíos ni el guion largo', () => {
    for (const [k, v] of all) {
      expect(v.trim(), k).not.toBe('');
      expect(v.includes('—'), k).toBe(false);
    }
  });

  it('cada plural tiene su forma singular y plural', () => {
    const keys = new Set(all.map(([k]) => k));
    for (const k of keys) {
      if (k.endsWith('_one')) expect(keys.has(k.replace(/_one$/, '_other')), k).toBe(true);
      if (k.endsWith('_other')) expect(keys.has(k.replace(/_other$/, '_one')), k).toBe(true);
    }
  });

  it('traduce con plurales, valores y fechas en español', () => {
    expect(t('offline.porSubir', { count: 1 })).toBe('1 repaso por subir');
    expect(t('offline.porSubir', { count: 3 })).toBe('3 repasos por subir');
    expect(t('repertorio.volverArbol', { name: 'Najdorf' })).toBe('Volver al árbol de Najdorf');
    expect(fecha('2026-11-19T12:00:00Z', { day: 'numeric', month: 'long' })).toBe('19 de noviembre');
  });
});

describe('miles con miniespacio', async () => {
  const { conMiles, numero, t } = await import('./index');
  it('separa los miles de 5 cifras en adelante, no los de 4 ni los decimales', () => {
    expect(conMiles('74691254 partidas')).toBe('74 691 254 partidas');
    expect(conMiles('1519 posiciones en 2026')).toBe('1519 posiciones en 2026');
    expect(conMiles('0,123456')).toBe('0,123456');
    expect(numero(74691254)).toBe('74 691 254');
  });
  it('se aplica a los textos traducidos', () => {
    expect(t('lichess.titulo', { count: 74691254, nivel: 'x' })).toContain('74 691 254');
  });
});
