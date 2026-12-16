// Ficha de la jugada: con el ajuste de partidas encendido sale "Aciertos en partidas" (solo en jugadas tuyas).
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

/** Responde con `body` sin ir al servidor (así la prueba no depende de lo lento que esté). */
async function reply(route: Route, body: unknown) {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const single = (route.request().headers()['accept'] ?? '').includes('vnd.pgrst.object');
  await route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(single && Array.isArray(body) ? body[0] : body) });
}

async function mockData(page: Page, gamesOn: boolean, gamesFail = false) {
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
  const first = rows[0];
  await page.route(/\/rest\/v1\/move_cards\?/, only(() => true, [
    { epd: first.from_epd, to_epd: first.to_epd, fsrs: null, due: '2026-12-01T00:00:00Z', successes: 4, failures: 0, streak: 1, seen_at: null },
  ]));
  await page.route(/\/rest\/v1\/rpc\/move_review_totals_for/, (route) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    if (gamesFail) return route.fulfill({ status: 404, headers: cors, contentType: 'application/json', body: JSON.stringify({ message: 'Could not find the function' }) });
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify([{ epd: first.from_epd, to_epd: first.to_epd, study_ok: 1, study_fail: 0, game_ok: 3, game_fail: 1 }]) });
  });
  // El ajuste viaja con la cuenta: se sustituye lo que diga el servidor.
  await page.route(/\/rest\/v1\/user_settings\?/, only(() => true, { data: { 'tabiya-ajustes-estudio': JSON.stringify({ gamesCountAsReview: gamesOn }) } }));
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

const move = (page: Page, san: string) => page.locator('.tree button', { hasText: san }).first().click();

test('con el ajuste de partidas apagado no sale "Aciertos en partidas"', async ({ page }) => {
  await mockData(page, false);
  await openRepertoire(page);
  await move(page, 'e4');
  await expect(page.locator('.pos-stats').first()).toBeVisible();
  await expect(page.getByText('Aciertos en partidas')).toHaveCount(0);
});

test('con el ajuste encendido sale el porcentaje de partidas junto a los aciertos', async ({ page }) => {
  await mockData(page, true);
  await openRepertoire(page);
  await move(page, 'e4');
  await expect(page.locator('.pos-stats div', { hasText: 'Aciertos en partidas' })).toContainText('75 % (3/4)');
  await expect(page.locator('.pos-stats div', { hasText: 'Aciertos en estudio' })).toContainText('100 % (1/1)');
});

test('en una jugada del rival no sale "Aciertos en partidas"', async ({ page }) => {
  await mockData(page, true);
  await openRepertoire(page);
  await move(page, 'e4');
  await move(page, 'e5');
  await expect(page.getByText('Aciertos en partidas')).toHaveCount(0);
});

test('con el ajuste encendido y sin partidas en esa jugada, las partidas salen 0/0', async ({ page }) => {
  await mockData(page, true);
  await openRepertoire(page);
  await move(page, 'e4');
  await move(page, 'e5');
  await move(page, 'Nf3');
  await expect(page.locator('.pos-stats div', { hasText: 'Aciertos en partidas' })).toContainText('0 % (0/0)');
});

test('si no se pueden leer las partidas, la fila de partidas dice sin datos y no 0/0', async ({ page }) => {
  await mockData(page, true, true);
  await openRepertoire(page);
  await move(page, 'e4');
  await expect(page.locator('.pos-stats').first()).toBeVisible();
  await expect(page.locator('.pos-stats div', { hasText: 'Aciertos en partidas' })).toContainText('–');
  await expect(page.locator('.pos-stats div', { hasText: 'Aciertos en partidas' })).not.toContainText('0/0');
});
