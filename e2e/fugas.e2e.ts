// "Dónde pierdes puntos": las dos listas, el filtro de color, "Practicar", "Elegir respuesta" (sin guardar nada)
// y el estado vacío en un móvil de 390 px. Todos los datos se sustituyen en el navegador (page.route).
import { test, expect, type Page, type Route } from '@playwright/test';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range' };
const ID = '10000000-0000-0000-0000-000000000001';

const pos = Chess.default();
const epdOf = () => makeFen(pos.toSetup()).split(' ').slice(0, 4).join(' ');
const START = epdOf();
// Repertorio de negras: 1.e4 e5.
const moves = ['e4', 'e5'].map((san, i) => {
  const from = epdOf();
  const m = parseSan(pos, san)!;
  const uci = makeUci(m);
  pos.play(m);
  return { repertoire_id: ID, from_epd: from, to_epd: epdOf(), san, uci, ours: i === 1, priority: 0, important: false, no_study: false };
});
const AFTER_E5 = epdOf();

const leak = (o: Record<string, unknown>) => ({ rep: ID, rep_name: 'Contra la escocesa con un nombre muy largo', color: 'black', ply: 3, games: 6, win: 1, draw: 1, loss: 4, ...o });

async function mock(page: Page, empty = false) {
  const seen = { writes: [] as string[], rpc: [] as string[] };
  await page.route(/\/rest\/v1\//, async (route: Route) => {
    const req = route.request();
    const method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    const url = new URL(req.url());
    const path = url.pathname.split('/rest/v1/')[1];
    const single = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object');
    const send = (body: unknown) => route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(single && Array.isArray(body) ? body[0] ?? null : body) });
    if (path === 'repertoire_moves' && method !== 'GET') { seen.writes.push(req.postData() ?? ''); return send([]); }
    if (path.startsWith('rpc/games_')) seen.rpc.push(`${path.slice(4)}:${req.postData() ?? ''}`);
    const rep = { id: ID, name: 'Escocesa', color: 'black', root_epd: START, updated_at: '2027-01-01T00:00:00Z' };
    if (path === 'repertoires') return send([{ ...rep, repertoire_moves: [{ count: moves.length }] }]);
    if (path === 'repertoire_moves') return send(url.searchParams.has('or') ? [{ repertoire_id: ID, repertoires: rep }] : moves);
    if (path === 'rpc/exits_stale') return send(false);
    // Sin datos de Lichess: una lista vacía no es una respuesta posible y puede tirar la pantalla del árbol.
    if (path === 'rpc/explorer_fetch') return send({ error: 'sin_token' });
    if (path === 'rpc/games_overview') return send({ total_games: 40, global: { games: 40, ac_pct: 78, cob_pct: 72, lle: 8 }, reps: [{ ...rep, games: 40, ac_pct: 78, cob_pct: 72, lle: 8, dep: 10 }] });
    if (path === 'rpc/games_rep_summary') {
      const games = req.postData()?.includes('"p_color":"black"') ? 12 : 40;
      return send({ recent: true, total: { games, end: games, gap: 0, mine: 0, mine_n: 0, mine_pts: 0, other_n: games, other_pts: 6 }, reps: [], branches: [] });
    }
    if (path === 'rpc/games_evolution') return send([]);
    if (path === 'rpc/games_leaks') return send(empty ? { mine: [], gap: [] } : {
      mine: [leak({ epd: AFTER_E5, played: 'Nf3' })],
      gap: [leak({ epd: AFTER_E5, played: 'd3' }), leak({ rep: null, rep_name: null, epd: START, ply: 1, played: 'f4', win: 2, draw: 0, loss: 3, games: 5 })],
    });
    return send([]);
  });
  return seen;
}

const abrir = async (page: Page) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/stats');
  return page.locator('.global-stats');
};
const sinDesplazamiento = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('las dos listas, las pestañas del móvil y el filtro de color', async ({ page }) => {
  const seen = await mock(page);
  const sec = await abrir(page);
  await expect(sec.locator('.fugas .mine .fuga')).toHaveCount(1, { timeout: 30_000 });
  await expect(sec.locator('.fugas .mine')).toContainText('Fallaste 6 veces');
  await expect(sec.locator('.fugas .mine')).toContainText('1 ganada, 1 tablas, 4 perdidas');
  await expect(sec.locator('.fugas .gap')).toBeHidden();
  await sec.getByRole('button', { name: 'Te falta en el libro' }).click();
  await expect(sec.locator('.fugas .gap .fuga')).toHaveCount(2);
  await expect(sec.locator('.fugas .gap')).toContainText('Sin repertorio · 1.f4');
  expect(await sinDesplazamiento(page)).toBe(true);
  await sec.getByRole('group', { name: 'Color' }).getByRole('button', { name: 'Negras' }).click();
  await expect.poll(() => seen.rpc.some((c) => c.startsWith('games_leaks') && c.includes('"p_color":"black"'))).toBe(true);
  await expect(sec.locator('.panel')).toContainText('12 partidas · 3 meses');
});

test('en el ordenador, las dos listas a la vez', async ({ page }) => {
  await mock(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/stats');
  await expect(page.locator('.fugas .mine .fuga')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.fugas .gap .fuga').first()).toBeVisible();
});

test('Practicar abre el estudio de ese repertorio', async ({ page }) => {
  await mock(page);
  const sec = await abrir(page);
  await sec.getByRole('button', { name: 'Practicar' }).click({ timeout: 30_000 });
  await expect(page).toHaveURL(new RegExp(`/repertoires/${ID}/study$`));
});

for (const [jugada, nth] of [['d3', 0], ['f4', 1]] as const) {
  test(`Elegir respuesta a ${jugada}: la jugada del rival queda provisional y no se guarda sola`, async ({ page }) => {
    const seen = await mock(page);
    const sec = await abrir(page);
    await sec.getByRole('button', { name: 'Te falta en el libro' }).click({ timeout: 30_000 });
    await sec.getByRole('button', { name: 'Elegir respuesta' }).nth(nth).click();
    await expect(page).toHaveURL(new RegExp(`/repertoires/${ID}$`));
    await expect(page.getByRole('button', { name: '✚ Introducir' })).toHaveAttribute('aria-pressed', 'true');
    // Si falla, que el informe diga qué había en pantalla.
    await expect(page.getByRole('button', { name: /^Guardar 1/ })).toBeDisabled().catch(async (e: Error) => {
      throw new Error(`${e.message}\nEn pantalla: ${(await page.locator('body').innerText()).slice(0, 900)}`);
    });
    await page.locator('button:visible', { hasText: 'Estadísticas' }).first().click();
    expect(seen.writes).toEqual([]);
  });
}

test('sin fugas: las dos listas dicen que no hay nada', async ({ page }) => {
  await mock(page, true);
  const sec = await abrir(page);
  await expect(sec.locator('.fugas .mine')).toContainText('Nada por ahora', { timeout: 30_000 });
  await sec.getByRole('button', { name: 'Te falta en el libro' }).click();
  await expect(sec.locator('.fugas .gap')).toContainText('Nada por ahora');
  expect(await sinDesplazamiento(page)).toBe(true);
});
