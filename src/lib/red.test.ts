import { describe, expect, it, vi } from 'vitest';
import { isNetworkError } from './local';
import { redFetch } from './red';

const json = () => new Response('[]', { headers: { 'content-type': 'application/json' } });
const user = { headers: { Authorization: 'Bearer token-de-usuario' } };

describe('redFetch', () => {
  it('no pide datos sin la sesión del usuario: es como estar sin red', async () => {
    const base = vi.fn(async () => json());
    const f = redFetch('anon', base);
    for (const init of [{ headers: { Authorization: 'Bearer anon' } }, {}]) {
      const e = await f('https://x.supabase.co/rest/v1/repertoires', init).catch((x) => x);
      expect(isNetworkError(e)).toBe(true);
    }
    expect(base).not.toHaveBeenCalled();
  });
  it('entrar y renovar la sesión sí salen con la clave pública', async () => {
    const base = vi.fn(async () => json());
    await redFetch('anon', base)('https://x.supabase.co/auth/v1/token', { headers: { Authorization: 'Bearer anon' } });
    expect(base).toHaveBeenCalled();
  });
  it('una red que no responde se corta y cuenta como sin red', async () => {
    const base = ((_i: unknown, o?: RequestInit) => new Promise((_ok, ko) => { o!.signal!.addEventListener('abort', () => ko(new DOMException('aborted', 'AbortError'))); })) as typeof fetch;
    const e = await redFetch('anon', base, 20)('https://x.supabase.co/rest/v1/games', user).catch((x) => x);
    expect(isNetworkError(e)).toBe(true);
  });
  it('la página de un portal wifi no es una respuesta', async () => {
    const base = async () => new Response('<html>Paga el wifi</html>', { status: 403, headers: { 'content-type': 'text/html' } });
    const e = await redFetch('anon', base)('https://x.supabase.co/auth/v1/token').catch((x) => x);
    expect(isNetworkError(e)).toBe(true);
  });
  it('lo demás pasa igual, con su estado y sus cabeceras', async () => {
    const base = async () => new Response('[1]', { status: 206, headers: { 'content-range': '0-0/5' } });
    const res = await redFetch('anon', base)('https://x.supabase.co/rest/v1/games', user);
    expect([res.status, res.headers.get('content-range'), await res.json()]).toEqual([206, '0-0/5', [1]]);
  });
});
