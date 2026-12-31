// Tree "Aciertos" switch: off by default, colors your moves when on, and is remembered.
// Data is replaced in the browser (page.route), so nothing reaches the test account.
import { test, expect, type Page, type Route } from '@playwright/test';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeUci } from 'chessops/util';
import { parseSan, makeSan } from 'chessops/san';

/** Líneas de prueba (repertorio de blancas): 1. e4 e5 2. Nf3 Nc6 / 2...Nf6 y 1...c5. Bifurcan 1...e5 (frente a c5) y 2...Nc6 (frente a Nf6). */
function line() {
  const epds: string[] = [];
  const seen = new Set<string>();
  const rows: { from_epd: string; uci: string; san: string; to_epd: string; ours: boolean; priority: number; important: boolean; no_study: boolean }[] = [];
  for (const sans of [['e4', 'e5', 'Nf3', 'Nc6'], ['e4', 'e5', 'Nf3', 'Nf6'], ['e4', 'c5']]) {
    const pos = Chess.default();
    if (epds.length === 0) epds.push(makeFen(pos.toSetup(), { epd: true }));
    for (const san of sans) {
      const move = parseSan(pos, san)!;
      const from = makeFen(pos.toSetup(), { epd: true });
      const ours = pos.turn === 'white';
      const uci = makeUci(move);
      const canonical = makeSan(pos, move);
      pos.play(move);
      const to = makeFen(pos.toSetup(), { epd: true });
      if (seen.has(from + uci)) continue;
      seen.add(from + uci);
      epds.push(to);
      rows.push({ from_epd: from, uci, san: canonical, to_epd: to, ours, priority: 1, important: false, no_study: false });
    }
  }
  return { epds, rows };
}

/** Responde con `body` sin ir al servidor (así la prueba no depende de lo lento que esté). */
async function reply(route: Route, body: unknown) {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const single = (route.request().headers()['accept'] ?? '').includes('vnd.pgrst.object');
  await route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(single && Array.isArray(body) ? body[0] : body) });
}

async function mockData(page: Page) {
  const { epds, rows } = line();
  const [start] = epds;
  const only = (match: (u: URL) => boolean, body: unknown) => async (route: Route) => {
    if (route.request().method() !== 'GET' || !match(new URL(route.request().url()))) return route.fallback();
    await reply(route, body);
  };
  await page.route(/\/rest\/v1\/repertoires\?/, only((u) => (u.searchParams.get('select') ?? '').includes('root_epd'),
    { name: 'Prueba de aciertos', color: 'white', root_epd: start }));
  await page.route(/\/rest\/v1\/repertoire_moves\?/, only((u) => (u.searchParams.get('select') ?? '').startsWith('from_epd'), rows));
  await page.route(/\/rest\/v1\/position_notes\?/, only(() => true, []));
  await page.route(/\/rest\/v1\/branch_names\?/, only(() => true, []));
  await page.route(/\/rest\/v1\/user_settings\?/, only(() => true, { data: {} }));
  // Los ajustes no se suben a la cuenta de prueba.
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await page.route(/\/rest\/v1\/rpc\/set_user_setting/, (route) =>
    route.fulfill({ status: route.request().method() === 'OPTIONS' ? 204 : 200, headers: cors, contentType: 'application/json', body: route.request().method() === 'OPTIONS' ? '' : 'null' }));
  const first = rows[0];
  await page.route(/\/rest\/v1\/rpc\/repertoire_recent_hits/, (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify([{ epd: first.from_epd, to: first.to_epd, r: [1, 1, 1, 1] }]) });
  });
}

async function openRepertoire(page: Page) {
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Repertorios' }).first().click();
  await page.locator('.rep-item').first().click();
  await expect(page.locator('.tree')).toBeVisible();
}

/** Vuelve al árbol sin recargar la página (lo puesto en la sesión se conserva). */
async function volverArbol(page: Page) {
  await page.locator('button:visible', { hasText: 'Repertorios' }).first().click();
  await page.locator('.rep-item').first().click();
  await expect(page.locator('.tree')).toBeVisible();
}

/** Va a Ajustes desde la barra. */
async function irAjustes(page: Page) {
  await page.locator('button:visible', { hasText: 'Ajustes' }).first().click();
  await expect(page.getByRole('heading', { name: 'Ajustes' })).toBeVisible();
  await page.locator('.settings-tabs').getByRole('button', { name: 'Estudio', exact: true }).click();
}

test('aciertos: apagado por defecto, se enciende en Ajustes, colorea el árbol y se recuerda', async ({ page }) => {
  await mockData(page);
  await openRepertoire(page);
  const e4 = page.locator('.tree button', { hasText: 'e4' }).first();
  await expect(e4).not.toHaveAttribute('style', /color/);
  await irAjustes(page);
  const toggle = page.getByRole('checkbox', { name: 'Aciertos' });
  await expect(page.locator('.tree-hits-legend')).toBeVisible(); // la leyenda de colores está en Ajustes
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await volverArbol(page);
  await expect(e4).toHaveAttribute('style', /--hit-100/);
  await irAjustes(page);
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await volverArbol(page);
  await expect(e4).not.toHaveAttribute('style', /color/);
});
