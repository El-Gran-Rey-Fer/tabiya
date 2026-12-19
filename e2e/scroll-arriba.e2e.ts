// Al entrar a un repertorio la página empieza arriba, no donde estaba la pantalla anterior.
// Reutiliza el árbol simulado de movil-ancho (mismos datos en el navegador).
import { test, expect, type Page, type Route } from '@playwright/test';

async function mockData(page: Page) {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
  const only = (match: (u: URL) => boolean, body: unknown) => async (route: Route) => {
    if (route.request().method() !== 'GET' || !match(new URL(route.request().url()))) return route.fallback();
    const real = await route.fetch().catch(() => null);
    if (!real) return;
    const headers = { ...real.headers() };
    for (const h of ['content-length', 'content-encoding', 'content-range']) delete headers[h];
    await route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(body) });
  };
  await page.route(/\/rest\/v1\/repertoires\?/, only((u) => (u.searchParams.get('select') ?? '').includes('root_epd'),
    { name: 'Prueba de scroll', color: 'white', root_epd: start }));
  await page.route(/\/rest\/v1\/repertoire_moves\?/, only((u) => (u.searchParams.get('select') ?? '').startsWith('from_epd'), []));
}

test('al abrir un repertorio la página empieza arriba aunque la anterior estuviera desplazada', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockData(page);
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Repertorios' }).first().click();
  await expect(page.locator('.rep-item').first()).toBeVisible({ timeout: 30_000 });
  // Pantalla anterior desplazada: se alarga la página y se baja antes de entrar.
  await page.evaluate(() => {
    document.body.style.minHeight = '4000px';
    window.scrollTo(0, 600);
    (document.querySelector('.rep-item') as HTMLElement).click();
  });
  await expect(page.locator('.board-wrap')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});
