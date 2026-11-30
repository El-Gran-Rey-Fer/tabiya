import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchServedSha, isNewVersion } from './version';

describe('isNewVersion', () => {
  it('avisa solo si los dos commits son texto y distintos', () => {
    expect(isNewVersion('aaa', 'bbb')).toBe(true);
    expect(isNewVersion('aaa', 'aaa')).toBe(false);
  });
  it('sin commit en alguno de los lados (local, sin red, respuesta rara) no avisa', () => {
    expect(isNewVersion(null, 'bbb')).toBe(false);
    expect(isNewVersion('aaa', null)).toBe(false);
    expect(isNewVersion('aaa', undefined)).toBe(false);
    expect(isNewVersion('', 'bbb')).toBe(false);
    expect(isNewVersion('aaa', '')).toBe(false);
    expect(isNewVersion(null, null)).toBe(false);
  });
});

describe('fetchServedSha', () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body }));

  it('devuelve el commit publicado, sin usar la caché y con un parámetro nuevo cada vez', async () => {
    const f = answer({ sha: 'abc123', version: 'v0.1' });
    vi.stubGlobal('fetch', f);
    expect(await fetchServedSha()).toBe('abc123');
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/^\/version\.json\?t=\d+$/);
    expect(init.cache).toBe('no-store');
  });
  it('sin red, con error del servidor o sin sha, devuelve null', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    expect(await fetchServedSha()).toBeNull();
    vi.stubGlobal('fetch', answer({ sha: 'x' }, false));
    expect(await fetchServedSha()).toBeNull();
    vi.stubGlobal('fetch', answer({ version: 'local' }));
    expect(await fetchServedSha()).toBeNull();
    vi.stubGlobal('fetch', answer({ sha: null }));
    expect(await fetchServedSha()).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => { throw new SyntaxError('no json'); } })));
    expect(await fetchServedSha()).toBeNull();
  });
});
