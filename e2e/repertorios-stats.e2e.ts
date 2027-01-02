// Estadísticas, "Tus repertorios": orden, "Ver los N", entrar en uno (cabecera y "Por rama") y volver, en un móvil
// de 390 px. Los datos se sustituyen en el navegador (page.route).
import { test, expect, type Page, type Route } from '@playwright/test';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range' };
const ID = (n: number) => `10000000-0000-0000-0000-00000000000${n}`;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
const NAMES = ['Italiana', 'Contra la Caro-Kann, variante del avance con un nombre muy largo', 'Semieslava', 'Escocesa'];
const counts = { games: 40, end: 14, gap: 16, mine: 10 };
const rep = (i: number, o: Record<string, unknown>) => ({ id: ID(i + 1), name: NAMES[i], color: 'white', key_epd: START, ...counts, n_elo: 40, exp: 20, ...o });
const REPS = [rep(0, { pts: 20 }), rep(1, { pts: 14 }), rep(2, { pts: 27 }), rep(3, { n_elo: 5, pts: 1, exp: 2.5 })];

async function mock(page: Page) {
  await page.route(/\/rest\/v1\//, async (route: Route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    const path = new URL(req.url()).pathname.split('/rest/v1/')[1];
    const single = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object');
    const send = (body: unknown) => route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(single && Array.isArray(body) ? body[0] ?? null : body) });
    const row = { id: ID(2), name: NAMES[1], color: 'white', root_epd: START, updated_at: '2027-01-01T00:00:00Z' };
    if (path === 'repertoires') return send([{ ...row, repertoire_moves: [{ count: 0 }] }]);
    if (path === 'rpc/exits_stale') return send(false);
    if (path === 'rpc/games_overview') return send({ total_games: 160, global: {}, reps: [] });
    if (path === 'rpc/games_evolution') return send([]);
    if (path === 'rpc/games_leaks') return send({ mine: [], gap: [] });
    if (path === 'rpc/games_rep_summary') {
      const one = /"p_rep":"([^"]+)"/.exec(req.postData() ?? '')?.[1];
      return send({
        recent: true,
        total: { games: one ? 40 : 160, end: 56, gap: 64, mine: 40, mine_n: 10, mine_pts: 4, other_n: 30, other_pts: 18 },
        reps: one ? REPS.filter((r) => r.id === one) : REPS,
        branches: one ? [{ epd: 'x', name: 'Variante Short', ...counts, n_elo: 40, pts: 20, exp: 20 }, { epd: null, name: null, ...counts, n_elo: 3, pts: 1, exp: 1.5 }] : [],
      });
    }
    return send([]);
  });
}

const sinDesplazamiento = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('fichas en orden, ver todos, entrar en un repertorio y volver', async ({ page }) => {
  await mock(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/stats');
  const sec = page.locator('.global-stats');
  await expect(sec.locator('.ficha')).toHaveCount(3, { timeout: 30_000 });
  await expect(sec.locator('.ficha').first()).toContainText(NAMES[1]);
  await expect(sec.locator('.ficha').first()).toContainText('40 partidas · 25%');
  await expect(sec.locator('.panel .frase')).toHaveText('Te sales tú en 3 de cada 10 partidas.');
  await sec.getByRole('button', { name: 'Ver los 4' }).click();
  await expect(sec.locator('.ficha')).toHaveCount(4);
  await expect(sec.locator('.ficha').nth(3)).toContainText('Pocas partidas');
  expect(await sinDesplazamiento(page)).toBe(true);

  await sec.locator('.ficha').first().click();
  await expect(page).toHaveURL(new RegExp(`/repertoires/${ID(2)}/stats$`));
  await expect(page.locator('.rep-titulo')).toContainText(NAMES[1]);
  await expect(page.locator('.ramas .rama')).toHaveCount(2);
  await expect(page.locator('.ramas .rama').first()).toContainText('Variante Short');
  await expect(page.locator('.ramas .rama').nth(1)).toContainText('Resto');
  expect(await sinDesplazamiento(page)).toBe(true);

  await page.locator('.rep-header').getByRole('button', { name: 'Estadísticas' }).click();
  await expect(page).toHaveURL(/\/stats$/);
  await expect(page.locator('.global-stats .ficha')).toHaveCount(3);
});
