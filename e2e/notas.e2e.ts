// Notas del plan en el estudio: tras responder se ven el texto y las formas; antes, nada.
// Los datos del repertorio se sustituyen en el navegador (page.route) por una línea fija
// con notas, y los repasos no se suben: no se toca la cuenta de prueba.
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
  const [start, afterE4] = epds;
  const only = (match: (u: URL) => boolean, body: unknown) => async (route: Route) => {
    if (route.request().method() !== 'GET' || !match(new URL(route.request().url()))) return route.fallback();
    await reply(route, body);
  };
  await page.route(/\/rest\/v1\/repertoires\?/, only((u) => (u.searchParams.get('select') ?? '').includes('root_epd'),
    { name: 'Prueba de notas', color: 'white', root_epd: start }));
  await page.route(/\/rest\/v1\/repertoire_moves\?/, only((u) => (u.searchParams.get('select') ?? '').startsWith('from_epd'), rows));
  await page.route(/\/rest\/v1\/position_notes\?/, only(() => true, [
    { epd: start, comment: 'Plan general de prueba: ocupar el centro.', shapes: [{ orig: 'e2', dest: 'e4', brush: 'green' }] },
    { epd: afterE4, comment: 'Segunda nota de prueba.', shapes: [{ orig: 'e4', brush: 'yellow' }, { orig: 'g1', dest: 'f3', brush: 'blue' }] },
  ]));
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

test('tras responder, el estudio enseña el plan de la posición; antes no', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await mockData(page);
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Repertorios' }).first().click();
  await page.locator('.rep-item').first().click();
  await page.getByRole('button', { name: 'Estudiar', exact: true }).click();

  // La pregunta está lista cuando sale la flecha de la jugada nueva. Aún no hay ninguna nota.
  // (una flecha vertical no tiene ancho: Playwright la da por oculta, así que se cuentan, no se miran.)
  await expect(page.locator('.study .cg-shapes line')).not.toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator('.study-plan')).toHaveCount(0);
  await expect(page.getByText('Plan general de prueba')).toHaveCount(0);

  // Se juega e4 (la de la flecha).
  const from = await squareAt(page, 'e2');
  await page.mouse.click(from.x, from.y);
  const to = await squareAt(page, 'e4');
  await page.mouse.click(to.x, to.y);

  const plan = page.locator('.study-plan');
  await expect(plan).toBeVisible();
  await expect(plan.locator('.study-plan-title')).toHaveText('Plan');
  // Primero la nota de la posición de la pregunta y después la de la posición a la que lleva la jugada.
  await expect(plan.locator('.study-plan-text')).toHaveText(['Plan general de prueba: ocupar el centro.', 'Segunda nota de prueba.']);
  expect(errors).toEqual([]);
});
