// Automatic folding: only the branch on the current path stays open; the others open by hand.
// Data is replaced in the browser (page.route), so nothing reaches the test account.
import { test, expect, type Page, type Route } from '@playwright/test';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeUci } from 'chessops/util';
import { parseSan, makeSan } from 'chessops/san';
import { englishNotation } from './english-notation';

/** Líneas de prueba (blancas): 1.e4 e5 2.Nf3 Nc6 / 2...Nf6, 1...c5 2.Nf3 d6 / 2...Nc6. Bifurcan 1.e4 (e5 frente a c5), 2.Nf3 tras 1...e5 y 2.Nf3 tras 1...c5. */
function line() {
  const epds: string[] = [];
  const seen = new Set<string>();
  const rows: { from_epd: string; uci: string; san: string; to_epd: string; ours: boolean; priority: number; important: boolean; no_study: boolean }[] = [];
  for (const sans of [['e4', 'e5', 'Nf3', 'Nc6'], ['e4', 'e5', 'Nf3', 'Nf6'], ['e4', 'c5', 'Nf3', 'd6'], ['e4', 'c5', 'Nf3', 'Nc6']]) {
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

/** Responde con `body` en lugar de lo que diga el servidor (conservando sus cabeceras, p. ej. las de CORS). */
async function reply(route: Route, body: unknown) {
  const real = await route.fetch().catch(() => null);
  if (!real) return;
  const headers = { ...real.headers() };
  for (const h of ['content-length', 'content-encoding', 'content-range']) delete headers[h];
  await route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(body) });
}

async function mockData(page: Page) {
  await englishNotation(page);
  const { epds, rows } = line();
  const [start] = epds;
  const only = (match: (u: URL) => boolean, body: unknown) => async (route: Route) => {
    if (route.request().method() !== 'GET' || !match(new URL(route.request().url()))) return route.fallback();
    await reply(route, body);
  };
  await page.route(/\/rest\/v1\/repertoires\?/, only((u) => (u.searchParams.get('select') ?? '').includes('root_epd'),
    { name: 'Prueba de plegado', color: 'white', root_epd: start }));
  await page.route(/\/rest\/v1\/repertoire_moves\?/, only((u) => (u.searchParams.get('select') ?? '').startsWith('from_epd'), rows));
  await page.route(/\/rest\/v1\/position_notes\?/, only(() => true, []));
  await page.route(/\/rest\/v1\/branch_names\?/, only(() => true, []));
  // Los ajustes no se suben a la cuenta de prueba.
  await page.route(/\/rest\/v1\/rpc\/set_user_setting/, (route) =>
    route.fulfill({
      status: route.request().method() === 'OPTIONS' ? 204 : 200,
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
      contentType: 'application/json',
      body: route.request().method() === 'OPTIONS' ? '' : 'null',
    }));
  // Sin tarjetas: la primera jugada es nueva (sale con su flecha). Y los repasos no se suben.
  await page.route(/\/rest\/v1\/move_cards\?/, only(() => true, []));
  await page.route(/\/rest\/v1\/rpc\/save_(move_)?review/, (route) =>
    route.fulfill({
      status: route.request().method() === 'OPTIONS' ? 204 : 200,
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
      contentType: 'application/json',
      body: route.request().method() === 'OPTIONS' ? '' : 'null',
    }));
}

async function openRepertoire(page: Page) {
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Repertorios' }).first().click();
  await page.locator('.rep-item').first().click();
  await expect(page.locator('.tree')).toBeVisible();
}

// Espera a las peticiones que las rutas del test aún tengan en curso, para que ninguna llegue después de cerrar la prueba.
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'wait' });
});

const move = (page: Page, san: string) => page.locator('.tree button', { hasText: san }).first().click();
const toggles = (page: Page) => page.locator('.tree-toggle');

test('solo está desplegada la bifurcación del camino actual y se abre a mano', async ({ page }) => {
  await mockData(page);
  await openRepertoire(page);
  // Sin camino elegido, la bifurcación tras 1.e4 sale plegada y 1.e4 la abre.
  await expect(page.locator('.tree button', { hasText: 'e5' })).toHaveCount(0);
  await move(page, 'e4');
  await move(page, 'e5');
  // Camino 1.e4 e5: la bifurcación de 1.e4 está abierta y se ve el arranque de c5.
  await expect(page.locator('.tree button', { hasText: 'c5' })).toHaveCount(1);
  // La bifurcación de 2.Nf3 tras 1...c5 queda plegada: no se ve d6 y sí el resumen.
  await expect(page.locator('.tree button', { hasText: 'd6' })).toHaveCount(0);
  await expect(page.locator('.tree').getByText('2 variantes')).toHaveCount(1);
  // El + la abre a mano.
  await page.locator('.tree-toggle[aria-label="Desplegar"]').first().click();
  await expect(page.locator('.tree button', { hasText: 'd6' })).toHaveCount(1);
  // Al cambiar de camino, la del camino nuevo está abierta y la anterior queda plegada.
  await move(page, 'c5');
  await expect(page.locator('.tree button', { hasText: 'Nf6' })).toHaveCount(0);
  // Cerrar a mano una del camino.
  const abiertos = await page.locator('.tree-toggle[aria-label="Plegar"]').count();
  await page.locator('.tree-toggle[aria-label="Plegar"]').last().click();
  await expect(page.locator('.tree-toggle[aria-label="Plegar"]')).toHaveCount(abiertos - 1);
  await expect(toggles(page).first()).toBeVisible();
});
