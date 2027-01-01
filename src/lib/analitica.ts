// Analítica de visitas sin cookies (Vercel Web Analytics). Solo cuenta qué pantallas se usan y cuánto tiempo.
// Nunca se envían ids de repertorio, correos ni nombres: las rutas se normalizan antes de salir del navegador.
import { inject, pageview } from '@vercel/analytics';
import { EVENT, parseRoute } from './route';

/** Ruta sin datos personales: el id de un repertorio se sustituye por ':id'. */
export function rutaParaAnalitica(pathname: string): string {
  const r = parseRoute(pathname);
  switch (r.name) {
    case 'home': return '/home';
    case 'reps': return '/repertoires';
    case 'stats': return '/stats';
    case 'settings': return '/settings';
    case 'privacy': return '/privacy';
    case 'legal': return '/legal';
    case 'practice': return `/practice/${r.mode}`;
    case 'rep': return r.mode ? `/repertoires/:id/${r.mode}` : '/repertoires/:id';
    default: return '/desconocida';
  }
}

/** URL absoluta (origen + ruta normalizada) que exige el endpoint de Vercel: debe empezar por http(s)://. */
export function urlParaAnalitica(url: string, origin: string): string {
  const { pathname } = new URL(url, origin);
  return new URL(rutaParaAnalitica(pathname), origin).href;
}

let ultimaDireccion: string | null = null;

/** Envía una vista de la pantalla actual, una vez por cada cambio de dirección del navegador. */
function enviarVista() {
  if (location.pathname === ultimaDireccion) return;
  ultimaDireccion = location.pathname;
  const ruta = rutaParaAnalitica(location.pathname);
  pageview({ route: ruta, path: ruta });
}

/**
 * Arranca la analítica. Solo en la versión publicada y en un navegador normal:
 * no carga en desarrollo ni en las pruebas de Playwright (navigator.webdriver).
 */
export function iniciarAnalitica() {
  if (!import.meta.env.PROD || navigator.webdriver) return;
  inject({
    mode: 'production',
    // El router propio usa pushState y replaceState: las vistas se envían a mano, ya normalizadas.
    disableAutoTrack: true,
    beforeSend: (e) => ({ ...e, url: urlParaAnalitica(e.url, location.origin) }),
  });
  enviarVista();
  window.addEventListener('popstate', enviarVista);
  window.addEventListener(EVENT, enviarVista);
}
