// Al guardar las jugadas nuevas, la app sale sola del modo Introducir.
// Datos simulados: no se toca la cuenta de prueba.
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
    { name: 'Prueba de introducir', color: 'white', root_epd: start }));
  await page.route(/\/rest\/v1\/repertoire_moves\?/, only((u) => (u.searchParams.get('select') ?? '').startsWith('from_epd'), []));
  // Guardar jugadas: se acepta sin escribir nada.
  await page.route(/\/rest\/v1\/repertoire_moves/, async (route) => {
    if (route.request().method() === 'GET') return route.fallback();
    await route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
  });
}

test('tras guardar las jugadas nuevas se sale solo del modo Introducir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockData(page);
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Repertorios' }).first().click();
  await page.locator('.rep-item').first().click();
  await expect(page.locator('.board-wrap')).toBeVisible({ timeout: 30_000 });

  const introducir = page.getByRole('button', { name: '✚ Introducir', exact: true });
  await introducir.click();
  await expect(introducir).toHaveAttribute('aria-pressed', 'true');

  // e2 a e4 con dos clics en las casillas (blancas abajo).
  const box = (await page.locator('.board-wrap cg-board').boundingBox())!;
  const at = (sq: string) => ({
    x: box.x + ((sq.charCodeAt(0) - 97 + 0.5) * box.width) / 8,
    y: box.y + ((8 - Number(sq[1]) + 0.5) * box.height) / 8,
  });
  await page.mouse.click(at('e2').x, at('e2').y);
  await page.mouse.click(at('e4').x, at('e4').y);

  const guardar = page.getByRole('button', { name: /^Guardar \d+ jugadas?$/ });
  await expect(guardar).toBeVisible();
  const request = page.waitForRequest((r) => r.method() === 'POST' && /repertoire_moves/.test(r.url()));
  await guardar.click();
  await request;

  await expect(introducir).not.toHaveAttribute('aria-pressed', 'true');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
