// Plan notes in study mode: after answering, the note text and the arrows show; before that, nothing.
// Repertoire data is replaced in the browser (page.route) with a fixed line that has notes. Reviews are not saved, so the test account is not touched.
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
  const real = await route.fetch().catch(() => null);
  if (!real) return;
  const headers = { ...real.headers() };
  for (const h of ['content-length', 'content-encoding', 'content-range']) delete headers[h];
  await route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(body) });
}

async function mockData(page: Page, withNotes = true) {
  const { epds, rows } = line();
  const [start, afterE4] = epds;
  const only = (match: (u: URL) => boolean, body: unknown) => async (route: Route) => {
    if (route.request().method() !== 'GET' || !match(new URL(route.request().url()))) return route.fallback();
    await reply(route, body);
  };
  await page.route(/\/rest\/v1\/repertoires\?/, only((u) => (u.searchParams.get('select') ?? '').includes('root_epd'),
    { name: 'Prueba de notas', color: 'white', root_epd: start }));
  await page.route(/\/rest\/v1\/repertoire_moves\?/, only((u) => (u.searchParams.get('select') ?? '').startsWith('from_epd'), rows));
  await page.route(/\/rest\/v1\/position_notes\?/, only(() => true, !withNotes ? [] : [
    { epd: start, comment: 'Plan general de prueba: ocupar el centro.', shapes: [{ orig: 'e2', dest: 'e4', brush: 'green' }] },
    { epd: afterE4, comment: 'Segunda nota de prueba.', shapes: [{ orig: 'e4', brush: 'yellow' }, { orig: 'g1', dest: 'f3', brush: 'blue' }] },
  ]));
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

/** Casilla del tablero en pantalla (blancas abajo). */
async function squareAt(page: Page, square: string) {
  const board = page.locator('.study cg-board');
  await board.scrollIntoViewIfNeeded();
  const box = (await board.boundingBox())!;
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  return { x: box.x + ((file + 0.5) * box.width) / 8, y: box.y + ((8 - rank + 0.5) * box.height) / 8 };
}

/** Abre el estudio con los datos simulados y espera a la primera pregunta (jugada nueva, con su flecha). */
async function startStudy(page: Page) {
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Repertorios' }).first().click();
  await page.locator('.rep-item').first().click();
  await page.getByRole('button', { name: 'Estudiar', exact: true }).click();
  // (una flecha vertical no tiene ancho: Playwright la da por oculta, así que se cuentan, no se miran.)
  await expect(page.locator('.study .cg-shapes line')).not.toHaveCount(0, { timeout: 30_000 });
}

/** Juega e4 (la de la flecha) con dos toques. */
async function playE4(page: Page) {
  const from = await squareAt(page, 'e2');
  await page.mouse.click(from.x, from.y);
  const to = await squareAt(page, 'e4');
  await page.mouse.click(to.x, to.y);
}

const CONTINUAR = (page: Page) => page.getByRole('button', { name: 'Continuar', exact: true });

test('tras acertar, el estudio se para y enseña el plan hasta pulsar Continuar; antes no hay nada', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await mockData(page);
  await startStudy(page);

  // Aún no hay ninguna nota.
  await expect(page.locator('.study-plan')).toHaveCount(0);
  await expect(CONTINUAR(page)).toHaveCount(0);
  await expect(page.getByText('Plan general de prueba')).toHaveCount(0);

  await playE4(page);

  const plan = page.locator('.study-plan');
  await expect(plan).toBeVisible();
  await expect(plan.locator('.study-plan-title')).toHaveText('Plan');
  // Primero la nota de la posición de la pregunta y después la de la posición a la que lleva la jugada.
  await expect(plan.locator('.study-plan-text')).toHaveText(['Plan general de prueba: ocupar el centro.', 'Segunda nota de prueba.']);
  await expect(CONTINUAR(page)).toBeVisible();

  // No avanza solo: pasado el tiempo que tardaría en jugar la respuesta rival, sigue parado.
  await page.waitForTimeout(2000);
  await expect(plan).toBeVisible();
  await expect(CONTINUAR(page)).toBeVisible();

  await CONTINUAR(page).click();
  // La caja se va y la partida sigue: llega la siguiente pregunta (2. Nf3, con su flecha) sin chivar nada.
  await expect(plan).toHaveCount(0);
  await expect(CONTINUAR(page)).toHaveCount(0);
  await expect(page.locator('.study .cg-shapes line')).not.toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator('.study-plan')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('sin nota con texto no hay pausa', async ({ page }) => {
  await mockData(page, false);
  await startStudy(page);
  await playE4(page);
  await expect(page.locator('.study-feedback')).toContainText('Correcto');
  await page.waitForTimeout(1500);
  await expect(page.locator('.study-plan')).toHaveCount(0);
  await expect(CONTINUAR(page)).toHaveCount(0);
});

test('con el ajuste desactivado no hay pausa ni caja del plan', async ({ page }) => {
  await mockData(page);
  await startStudy(page);
  await page.getByRole('button', { name: 'Ajustes del estudio' }).click();
  const ajuste = page.getByLabel('Pausar y mostrar comentarios');
  await expect(ajuste).toBeChecked();
  await ajuste.uncheck();
  await playE4(page);
  await expect(page.locator('.study-feedback')).toContainText('Correcto');
  await page.waitForTimeout(1500);
  await expect(page.locator('.study-plan')).toHaveCount(0);
  await expect(CONTINUAR(page)).toHaveCount(0);
});

// Edición de la nota en el árbol: se entra en edición, se tocan dos casillas (sale la flecha) y Guardar sube la nota.
test('en el árbol se edita la nota: dos toques dibujan una flecha y Guardar la guarda', async ({ page }) => {
  await mockData(page);
  const saved: { method: string; body: string }[] = [];
  await page.route(/\/rest\/v1\/position_notes/, async (route) => {
    const req = route.request();
    if (req.method() === 'GET') return route.fallback();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    saved.push({ method: req.method(), body: req.postData() ?? '' });
    await route.fulfill({ status: 201, headers: cors, contentType: 'application/json', body: '' });
  });
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Repertorios' }).first().click();
  await page.locator('.rep-item').first().click();
  await expect(page.locator('.tree')).toBeVisible();

  const shapes = page.locator('.board-wrap .cg-shapes line');
  // La nota de la posición inicial: texto y una flecha (e2 a e4).
  await expect(page.locator('.note-box .note-text')).toHaveText('Plan general de prueba: ocupar el centro.');
  await expect(shapes).toHaveCount(1);

  await page.getByRole('button', { name: 'Editar nota', exact: true }).click();
  // Con el ratón se dibuja con el botón derecho (arrastrando), como en Lichess.
  const draw = async (from: string, to: string) => {
    const board = page.locator('.board-wrap cg-board');
    const box = (await board.boundingBox())!;
    const at = (sq: string) => ({
      x: box.x + ((sq.charCodeAt(0) - 97 + 0.5) * box.width) / 8,
      y: box.y + ((8 - Number(sq[1]) + 0.5) * box.height) / 8,
    });
    const a = at(from);
    const b = at(to);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.mouse.up({ button: 'right' });
  };
  await draw('d2', 'd4');
  await expect(shapes).toHaveCount(2);
  // El mismo trazo encima lo quita.
  await draw('d2', 'd4');
  await expect(shapes).toHaveCount(1);
  await draw('d2', 'd4');
  await expect(shapes).toHaveCount(2);

  const request = page.waitForRequest((r) => r.method() === 'POST' && /position_notes/.test(r.url()));
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await request;
  expect(saved).toHaveLength(1);
  expect(JSON.parse(saved[0].body)).toMatchObject({ comment: 'Plan general de prueba: ocupar el centro.', shapes: [{ orig: 'e2', dest: 'e4' }, { orig: 'd2', dest: 'd4' }] });
  // Tras guardar la app recarga las notas: que esa petición no siga en vuelo al acabar la prueba.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('Ver plan enseña la nota antes de responder y Ocultar plan la quita; sin notas no hay botón', async ({ page }) => {
  await mockData(page);
  await startStudy(page);
  await expect(page.locator('.study-plan')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ver plan', exact: true }).click();
  await expect(page.locator('.study-plan .study-plan-text')).toHaveText('Plan general de prueba: ocupar el centro.');
  await page.getByRole('button', { name: 'Ocultar plan', exact: true }).click();
  await expect(page.locator('.study-plan')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ver plan', exact: true })).toBeVisible();
});

test('sin notas no hay botón Ver plan', async ({ page }) => {
  await mockData(page, false);
  await startStudy(page);
  await expect(page.getByRole('button', { name: 'Ver plan', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Añadir nota', exact: true })).toBeVisible();
});

test('desde el estudio se añade una nota: escribir y Guardar sube la nota', async ({ page }) => {
  await mockData(page, false);
  const saved: { method: string; body: string }[] = [];
  await page.route(/\/rest\/v1\/position_notes/, async (route) => {
    const req = route.request();
    if (req.method() === 'GET') return route.fallback();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    saved.push({ method: req.method(), body: req.postData() ?? '' });
    await route.fulfill({ status: 201, headers: cors, contentType: 'application/json', body: '' });
  });
  await startStudy(page);
  await page.getByRole('button', { name: 'Añadir nota', exact: true }).click();
  // Mientras se edita, no se puede seguir.
  await page.getByLabel('Texto de la nota').fill('Nota escrita desde el estudio.');
  const request = page.waitForRequest((r) => r.method() === 'POST' && /position_notes/.test(r.url()));
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await request;
  expect(saved).toHaveLength(1);
  expect(JSON.parse(saved[0].body)).toMatchObject({ comment: 'Nota escrita desde el estudio.' });
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
