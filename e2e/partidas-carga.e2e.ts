// Partidas tab: if the summary fails, the other blocks still load and each failed block has its own Reintentar.
// The RPC calls are mocked, so the test does not depend on the account's data.
import { test, expect, type Page } from '@playwright/test';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const R1 = '10000000-0000-0000-0000-000000000001';

async function stub(page: Page, failing: string) {
  await page.route(/\/rest\/v1\/rpc\/(exits_stale|study_|games_)/, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    const name = /rpc\/([a-z_]+)/.exec(req.url())![1];
    if (name === failing) return route.fulfill({ status: 500, headers: cors, contentType: 'application/json', body: JSON.stringify({ message: 'boom' }) });
    const table: Record<string, unknown> = {
      exits_stale: false,
      games_overview: {
        total_games: 100,
        global: { games: 100, ac_pct: 78, cob_pct: 72, lle: 8 },
        reps: [{ id: R1, name: 'Italiana', color: 'white', games: 100, ac_pct: 85, cob_pct: 78, lle: 11, dep: 16 }],
      },
      games_evolution: [],
      games_to_study: { games: [], study: [] },
      games_gaps: [],
      games_by_branch: [],
      games_heat: { total: 0, nodes: [] },
    };
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(table[name] ?? null) });
  });
}

test('Partidas: si falla el resumen, los demás bloques se ven y cada uno tiene Reintentar', async ({ page }) => {
  await stub(page, 'games_overview');
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/');
  const sec = page.locator('.global-stats');
  await page.locator('button:visible', { hasText: 'Estadísticas' }).first().click();
  await sec.getByRole('button', { name: 'Partidas', exact: true }).click();
  await expect(sec.getByText('Sin datos')).toBeVisible({ timeout: 30_000 });
  await expect(sec.getByRole('heading', { name: 'Para estudiar' })).toBeVisible();
  await expect(sec.getByRole('heading', { name: 'Jugadas del rival sin cubrir' })).toBeVisible();
  await expect(sec.getByRole('button', { name: 'Reintentar' }).first()).toBeVisible();
});
