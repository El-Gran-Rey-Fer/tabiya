// Estadísticas v3: "Para estudiar" (las fugas que más puntos cuestan). Las RPC se simulan y se mira en 375 px.
import { test, expect, type Page } from '@playwright/test';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const SUMMARY = { total: { games: 100 }, stale: false, seasons: [] };
const SPLIT = [
  { key: 'end', games: 50, win: 30, draw: 10, loss: 10 },
  { key: 'gap', games: 30, win: 12, draw: 6, loss: 12 },
  { key: 'mine', games: 20, win: 4, draw: 2, loss: 14 },
];
const PROG = ['2026-09', '2026-10', '2026-11'].map((key, i) => ({
  key, games: 20 + i, end_pct: 40 + i, gap_pct: 35, mine_pct: 25 - i, book_plies: 10, win: 10, draw: 5, loss: 5,
}));
const LEAKS = [
  { kind: 'mine', user_color: 'white', epd: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -', san: 'Nf3', ply: 3,
    repertoire_id: '00000000-0000-0000-0000-000000000001', expected: ['Bc4'], games: 8, win: 2, draw: 1, loss: 5, lost: 5.5 },
  { kind: 'gap', user_color: 'black', epd: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -', san: 'Qh5', ply: 4,
    repertoire_id: '00000000-0000-0000-0000-000000000002', expected: [], games: 4, win: 0, draw: 2, loss: 2, lost: 3 },
];

async function stub(page: Page, leaks: unknown[]) {
  await page.route(/\/rest\/v1\/rpc\/(stats_summary|stats_progress|stats_exit_split|stats_top_leaks)/, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    const name = /rpc\/([a-z_]+)/.exec(req.url())![1];
    const body = name === 'stats_exit_split' ? SPLIT : name === 'stats_progress' ? PROG : name === 'stats_top_leaks' ? leaks : SUMMARY;
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
  });
}

const openStats = async (page: Page) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Estadísticas' }).first().click();
  return page.locator('.global-stats');
};

test('Para estudiar: aparece debajo de Tu evolución con sus fugas y botones (móvil)', async ({ page }) => {
  await stub(page, LEAKS);
  const sec = await openStats(page);
  await expect(sec.locator('h3:text-is("Tu evolución")')).toBeVisible({ timeout: 30_000 });
  const titulo = sec.locator('h3:text-is("Para estudiar")');
  await expect(titulo).toBeVisible();
  const [yEvo, yEst] = await Promise.all([
    sec.locator('h3:text-is("Tu evolución")').boundingBox(), titulo.boundingBox(),
  ]);
  expect(yEst!.y).toBeGreaterThan(yEvo!.y);

  const cards = sec.locator('.leak-card');
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText('5,5');
  await expect(cards.nth(0).getByRole('button', { name: /^Estudiar/ })).toBeVisible();
  await expect(cards.nth(0)).toContainText('puntos perdidos');
  await expect(cards.nth(0)).toContainText('Blancas');
  await expect(cards.nth(1)).toContainText('4');
  await expect(cards.nth(1)).toContainText('Negras');
  await expect(cards.nth(1).getByRole('button', { name: /^Añadir/ })).toBeVisible();

  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(wide).toBe(false);
});

test('Para estudiar: sin fugas sale un vacío amable', async ({ page }) => {
  await stub(page, []);
  const sec = await openStats(page);
  await expect(sec.locator('h3:text-is("Para estudiar")')).toBeVisible({ timeout: 30_000 });
  await expect(sec.locator('.sin-fugas')).toContainText('Ninguna salida que se repita te está costando puntos.');
  await expect(sec.locator('.leak-card')).toHaveCount(0);
});
