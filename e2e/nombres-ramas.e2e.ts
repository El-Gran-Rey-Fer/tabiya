// Nombres de ramas en el editor: poner, cambiar y quitar; sin edición no hay enlace.
// Los datos se sustituyen en el navegador (page.route) y lo que se sube no llega a la cuenta de prueba.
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

const poner = (page: Page) => page.getByRole('button', { name: 'Poner nombre a esta rama', exact: true });
const move = (page: Page, san: string) => page.locator('.tree button', { hasText: san }).first().click();
const campo = (page: Page) => page.getByLabel('Nombre de la rama', { exact: true });
const guardar = (page: Page) => page.getByRole('button', { name: 'Guardar', exact: true }).click();

test('el nombre es de toda la rama y se pone desde cualquier jugada', async ({ page }) => {
  await mockData(page);
  const writes = await captureWrites(page);
  await openRepertoire(page);
  const box = page.locator('.branch-name');
  const text = box.locator('.branch-name-text');

  // Desde una jugada profunda (2.Nf3) se nombra la rama que empieza en 1...e5.
  await move(page, 'e5');
  await move(page, 'Nf3');
  await expect(box).toContainText('La rama empieza en 1...e5');
  await poner(page).click();
  await campo(page).fill('Abierta');
  await guardar(page);
  await expect(text).toHaveText('Rama: Abierta');
  expect(writes.filter((w) => w.method === 'POST')).toHaveLength(1);
  expect(writes[0].body).toContain('Abierta');

  // Lo ven la jugada de inicio y las siguientes.
  await move(page, 'e5');
  await expect(text).toHaveText('Rama: Abierta');
  await move(page, 'Nf3');
  await expect(text).toHaveText('Rama: Abierta');
  // La rama hermana (1...c5) no lo hereda, pero se puede nombrar.
  await move(page, 'c5');
  await expect(text).toHaveCount(0);
  await expect(poner(page)).toBeVisible();
  // 1.e4, sin alternativas, también se nombra (empieza en 1.e4).
  await move(page, 'e4');
  await expect(box).toContainText('La rama empieza en 1.e4');
  await expect(poner(page)).toBeVisible();

  // Subrama con su propio nombre (desde 3...Nxe5 no; desde 2...Nc6): la cadena muestra los dos.
  await move(page, 'e5');
  await move(page, 'Nf3');
  await move(page, 'Nc6');
  await poner(page).click();
  await campo(page).fill('Escocesa');
  await guardar(page);
  await expect(text).toHaveText('Rama: Abierta > Escocesa');
  // La otra subrama (2...Nf6) solo tiene el nombre de arriba.
  await move(page, 'Nf6');
  await expect(text).toHaveText('Rama: Abierta');

  // Cambiar y quitar.
  await move(page, 'Nc6');
  await box.getByRole('button', { name: 'Cambiar nombre', exact: true }).click();
  await expect(campo(page)).toHaveValue('Escocesa');
  await campo(page).fill('');
  await guardar(page);
  await expect(text).toHaveText('Rama: Abierta');
  await expect(poner(page)).toBeVisible();
  expect(writes.some((w) => w.method === 'DELETE')).toBe(true);
});

test('sin permiso de edición (sin conexión) no se ve el enlace', async ({ page }) => {
  await mockData(page);
  await openRepertoire(page);
  await move(page, 'e5');
  await expect(poner(page)).toBeVisible();
  await page.context().setOffline(true);
  await expect(poner(page)).toHaveCount(0);
  await expect(page.locator('.branch-name')).toHaveCount(0);
});
