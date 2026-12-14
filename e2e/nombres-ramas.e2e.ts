// Nombres de ramas en el editor: poner, cambiar y quitar; sin edición no hay enlace.
// Los datos se sustituyen en el navegador (page.route) y lo que se sube no llega a la cuenta de prueba.
import { test, expect, type Page, type Route } from '@playwright/test';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeUci } from 'chessops/util';
import { parseSan, makeSan } from 'chessops/san';

/** Línea de prueba: 1. e4 e5 2. Nf3, con el repertorio de blancas. */
function line() {
  const pos = Chess.default();
  const epds: string[] = [makeFen(pos.toSetup(), { epd: true })];
  const rows: { from_epd: string; uci: string; san: string; to_epd: string; ours: boolean; priority: number; important: boolean; no_study: boolean }[] = [];
  for (const san of ['e4', 'e5', 'Nf3']) {
    const move = parseSan(pos, san)!;
    const from = makeFen(pos.toSetup(), { epd: true });
    const ours = pos.turn === 'white';
    const uci = makeUci(move);
    const canonical = makeSan(pos, move);
    pos.play(move);
    const to = makeFen(pos.toSetup(), { epd: true });
    epds.push(to);
    rows.push({ from_epd: from, uci, san: canonical, to_epd: to, ours, priority: 1, important: false, no_study: false });
  }
  return { epds, rows };
}

/** Responde con `body` en lugar de lo que diga el servidor (conservando sus cabeceras, p. ej. las de CORS). */
async function reply(route: Route, body: unknown) {
  const real = await route.fetch();
  const headers = { ...real.headers() };
  for (const h of ['content-length', 'content-encoding', 'content-range']) delete headers[h];
  await route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(body) });
}

async function mockData(page: Page) {
  const { epds, rows } = line();
  const [start] = epds;
  const only = (match: (u: URL) => boolean, body: unknown) => async (route: Route) => {
    if (route.request().method() !== 'GET' || !match(new URL(route.request().url()))) return route.fallback();
    await reply(route, body);
  };
  await page.route(/\/rest\/v1\/repertoires\?/, only((u) => (u.searchParams.get('select') ?? '').includes('root_epd'),
    { name: 'Prueba de nombres', color: 'white', root_epd: start }));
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

/** Anota lo que se sube a branch_names (sin tocar la cuenta de prueba). */
async function captureWrites(page: Page) {
  const writes: { method: string; url: string; body: string }[] = [];
  await page.route(/\/rest\/v1\/branch_names/, async (route) => {
    const req = route.request();
    if (req.method() === 'GET') return route.fallback();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    writes.push({ method: req.method(), url: req.url(), body: req.postData() ?? '' });
    await route.fulfill({ status: 201, headers: cors, contentType: 'application/json', body: '' });
  });
  return writes;
}

async function openRepertoire(page: Page) {
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Repertorios' }).first().click();
  await page.locator('.rep-item').first().click();
  await expect(page.locator('.tree')).toBeVisible();
}

test('se pone nombre a una rama, se cambia y se quita', async ({ page }) => {
  await mockData(page);
  const writes = await captureWrites(page);
  await openRepertoire(page);
  const box = page.locator('.branch-name');

  await page.getByRole('button', { name: 'Poner nombre a esta rama', exact: true }).click();
  await page.getByLabel('Nombre de la rama').fill('Morra rechazado con Cf6');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(box.locator('.branch-name-text')).toHaveText('Rama: Morra rechazado con Cf6');
  expect(writes.filter((w) => w.method === 'POST')).toHaveLength(1);
  expect(writes[0].body).toContain('Morra rechazado con Cf6');

  await box.getByRole('button', { name: 'Cambiar', exact: true }).click();
  await expect(page.getByLabel('Nombre de la rama')).toHaveValue('Morra rechazado con Cf6');
  await page.getByLabel('Nombre de la rama').fill('Morra cambiado');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(box.locator('.branch-name-text')).toHaveText('Rama: Morra cambiado');

  // Con el texto vacío, Guardar quita el nombre.
  await box.getByRole('button', { name: 'Cambiar', exact: true }).click();
  await page.getByLabel('Nombre de la rama').fill('');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Poner nombre a esta rama', exact: true })).toBeVisible();
  await expect(box.locator('.branch-name-text')).toHaveCount(0);
  expect(writes.some((w) => w.method === 'DELETE')).toBe(true);
});

test('sin permiso de edición (sin conexión) y sin nombre no se ve el enlace', async ({ page }) => {
  await mockData(page);
  await openRepertoire(page);
  await expect(page.getByRole('button', { name: 'Poner nombre a esta rama', exact: true })).toBeVisible();
  await page.context().setOffline(true);
  await expect(page.getByRole('button', { name: 'Poner nombre a esta rama', exact: true })).toHaveCount(0);
  await expect(page.locator('.branch-name')).toHaveCount(0);
});
