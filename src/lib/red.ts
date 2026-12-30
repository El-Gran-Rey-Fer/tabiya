// Todo lo que se pide a Supabase pasa por aquí, para que una red mala se trate como "sin conexión":
// - ninguna petición espera para siempre (wifi que no responde);
// - a los datos nunca se llama sin la sesión del usuario (con el token caducado y sin poder
//   renovarlo, el servidor contestaría "sin permiso", que parece un fallo de verdad);
// - una página HTML (portal de un wifi público) no es una respuesta del servidor.

export const RED_ESPERA_MS = 30_000;

const sinRed = (porque: string) => new TypeError(`Failed to fetch (${porque})`);

export function redFetch(anonKey: string, base: typeof fetch = (i, o) => fetch(i, o), esperaMs = RED_ESPERA_MS): typeof fetch {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (new URL(url).pathname.startsWith('/rest/')) {
      const auth = new Headers(init?.headers).get('authorization');
      if (!auth || auth === `Bearer ${anonKey}`) throw sinRed('sin sesión');
    }
    const ctrl = new AbortController();
    const fuera = init?.signal;
    const abortar = () => ctrl.abort();
    if (fuera?.aborted) abortar();
    fuera?.addEventListener('abort', abortar);
    const reloj = setTimeout(abortar, esperaMs);
    try {
      const res = await base(input, { ...init, signal: ctrl.signal });
      if (res.headers.get('content-type')?.includes('text/html')) throw sinRed('respuesta que no es del servidor');
      // El tope vale también para el cuerpo: se lee entero antes de dar la respuesta por buena.
      const body = res.status === 204 || res.status === 205 || res.status === 304 ? null : await res.arrayBuffer();
      return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
    } catch (e) {
      if (ctrl.signal.aborted && !fuera?.aborted) throw sinRed('tarda demasiado');
      throw e;
    } finally {
      clearTimeout(reloj);
      fuera?.removeEventListener('abort', abortar);
    }
  };
}
