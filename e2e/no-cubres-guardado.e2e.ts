// "Lo que no cubres" sale de lo guardado en el servidor: al día se pinta sin recalcular; sin nada guardado se
// calcula una vez (white y black) y luego se enseña; si el cálculo falla, aviso y sin bucle.
// Las RPC de Estadísticas se simulan: la cuenta de prueba puede no tener partidas.
import { test, expect, type Page, type Route } from '@playwright/test';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const ROW = { epd: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -', san: 'e5', uci: 'e7e5', freq: 0.42, color: 'white', repertoire_id: null };
const SUMMARY = { total: { games: 5 }, stale: false, seasons: [] };

async function stub(page: Page, opts: { cached: () => unknown; refresh?: (route: Route) => Promise<void> | void }) {
  const calls: string[] = [];
  await page.route(/\/rest\/v1\/rpc\/(stats_summary|stats_progress|uncovered_cached|refresh_uncovered)/, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    const name = /rpc\/([a-z_]+)/.exec(req.url())![1];
    calls.push(name === 'refresh_uncovered' ? `${name}:${JSON.parse(req.postData() ?? '{}').p_filters?.color}` : name);
    if (name === 'refresh_uncovered' && opts.refresh) return opts.refresh(route);
    const body = name === 'stats_summary' ? SUMMARY : name === 'stats_progress' ? [] : name === 'uncovered_cached' ? opts.cached() : { computed: true };
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return calls;
}

async function openStats(page: Page) {
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Estadísticas' }).first().click();
  const sec = page.locator('.global-stats');
  await sec.locator('.todas-btn').click();
  return sec;
}
const titulo = (sec: ReturnType<Page['locator']>) => sec.locator('h3', { hasText: 'Lo que más te puede salir' });

test('lo guardado al día se pinta sin recalcular', async ({ page }) => {
  const calls = await stub(page, { cached: () => ({ rows: [ROW], stale: false }) });
  const sec = await openStats(page);
  await expect(titulo(sec)).toBeVisible({ timeout: 30_000 });
  await expect(sec.locator('table.stats-table', { hasText: '42 %' })).toBeVisible();
  await page.waitForTimeout(1000);
  expect(calls.filter((c) => c.startsWith('refresh_uncovered'))).toEqual([]);
});

test('sin nada guardado se calcula una vez (white, black) y luego aparece la tabla', async ({ page }) => {
  let done = false;
  const calls = await stub(page, { cached: () => (done ? { rows: [ROW], stale: false } : { rows: null, stale: true }), refresh: (route) => {
    if (route.request().postData()?.includes('black')) done = true;
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '{"computed":true}' });
  } });
  const sec = await openStats(page);
  await expect(titulo(sec)).toBeVisible({ timeout: 30_000 });
  const y0 = (await titulo(sec).boundingBox())!.y;
  await expect(sec.locator('table.stats-table', { hasText: '42 %' })).toBeVisible({ timeout: 30_000 });
  expect(calls.filter((c) => c.startsWith('refresh_uncovered'))).toEqual(['refresh_uncovered:white', 'refresh_uncovered:black']);
  // El título no se mueve al pasar de la carga a los datos
  expect(Math.abs((await titulo(sec).boundingBox())!.y - y0)).toBeLessThan(2);
});

test('si el recálculo falla, avisa y no lo repite en bucle', async ({ page }) => {
  const calls = await stub(page, { cached: () => ({ rows: null, stale: true }), refresh: (route) =>
    route.fulfill({ status: 500, headers: cors, contentType: 'application/json', body: '{"message":"canceling statement due to statement timeout"}' }) });
  const sec = await openStats(page);
  await expect(sec.locator('p.error')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  expect(calls.filter((c) => c.startsWith('refresh_uncovered'))).toHaveLength(1);
});
