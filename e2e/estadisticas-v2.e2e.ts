// Estadísticas v2, parte 1: cabecera con tres cifras, gráfica de % de puntos por mes o trimestre, y
// tarjetas por repertorio (Blancas y Negras) que filtran al tocarlas. Los datos se sustituyen en el
// navegador (page.route): no depende de las partidas de la cuenta de prueba.
import { test, expect, type Page, type Route } from '@playwright/test';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const R1 = '11111111-1111-4111-8111-111111111111';
const R2 = '22222222-2222-4222-8222-222222222222';

const respond = (route: Route, body: unknown) =>
  route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: CORS, body: '' })
    : route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(body) });

const card = (o: object) => ({ games: 10, win: 5, draw: 2, loss: 3, with_book: 10, mine: 2, end: 4, own_ok: 18, elo_games: 10, elo_pts: 6, elo_exp: 5.4, ...o });
const row = (key: string, win: number) => ({ key, games: 10, mine_pct: 20, book_plies: 8, win, draw: 0, loss: 10 - win });
const SUMMARY = {
  total: { games: 20, win: 10, draw: 4, loss: 6, elo: 1500, elo_sum: 30000, elo_n: 20, with_book: 20, mine: 4, gap: 6, end: 8, inside: 2, book_plies: 100 },
  byColor: [], bySpeed: [], mine: [], gaps: [], ends: [], openings: [], seasons: [], stale: false,
  openings_other: { games: 0, win: 0, draw: 0, loss: 0, elo_sum: 0, elo_n: 0 }, counts: { mine: 0, gaps: 0, ends: 0 },
};

async function mock(page: Page) {
  const summaryFilters: Record<string, string>[] = [];
  const periods: string[] = [];
  await page.route(/\/rest\/v1\/repertoires\?/, async (route) => {
    const sel = new URL(route.request().url()).searchParams.get('select') ?? '';
    if (route.request().method() !== 'GET' || !sel.includes('updated_at')) return route.fallback();
    await respond(route, [
      { id: R1, name: 'Italiana', color: 'white', updated_at: '2026-01-01T00:00:00Z', repertoire_moves: [{ count: 5 }] },
      { id: R2, name: 'Siciliana', color: 'black', updated_at: '2026-01-02T00:00:00Z', repertoire_moves: [{ count: 5 }] },
    ]);
  });
  await page.route('**/rpc/stats_summary', async (route) => {
    if (route.request().method() === 'POST') summaryFilters.push(route.request().postDataJSON().p_filters);
    await respond(route, SUMMARY);
  });
  await page.route('**/rpc/stats_progress', async (route) => {
    const body = route.request().method() === 'POST' ? route.request().postDataJSON() : {};
    if (route.request().method() === 'POST') periods.push(body.p_period);
    // Por mes: el repertorio Siciliana solo tiene un mes (sin línea, pero con su hueco).
    const rows = body.p_period !== 'month' ? [row('2026-1', 5), row('2026-2', 6)]
      : body.p_filters?.repertoire === R2 ? [row('2026-01', 5)] : [row('2026-01', 5), row('2026-02', 6)];
    await respond(route, rows);
  });
  await page.route('**/rpc/stats_cards', async (route) => {
    if (route.request().method() !== 'POST') return respond(route, null);
    const id = route.request().postDataJSON().p_filters?.repertoire;
    await respond(route, id === R1 ? card({ own_ok: 45, mine: 5 }) : id === R2 ? card({ win: 2, draw: 0, loss: 8, own_ok: 10, mine: 10, elo_pts: 2, elo_exp: 4 }) : card({}));
  });
  return { summaryFilters, periods };
}

test('Estadísticas v2: cabecera, gráfica por mes o trimestre y tarjetas que filtran', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const seen = await mock(page);

  await page.goto('/');
  await expect(page.locator('.library').first()).toBeVisible();
  await page.locator('button:visible', { hasText: 'Estadísticas' }).first().click();
  const sec = page.locator('.global-stats');

  // Cabecera: partidas, precisión en libro (18 aciertos y 2 salidas = 90 %) y % de puntos (10 + 4/2 de 20 = 60 %).
  const cifra = (name: string) => sec.locator('.stats-cifras > div', { has: page.locator('dt', { hasText: name }) }).locator('dd');
  await expect(cifra('Partidas')).toHaveText('20');
  await expect(cifra('Precisión en libro')).toHaveText('90 %');
  await expect(cifra('% de puntos')).toHaveText('60 %');
  // Tres cifras en rejilla de 3 columnas.
  const cols = await sec.locator('.stats-cifras').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  expect(cols).toBe(3);

  // Gráfica de % de puntos: por mes al empezar; el selector solo tiene Mes y Trimestre.
  const selector = sec.locator('.periodo-seg button');
  await expect(selector).toHaveText(['Mes', 'Trimestre']);
  await expect(sec.locator('.pchart')).toHaveCount(1);
  await expect(sec.locator('.pchart figcaption')).toHaveText('% de puntos por mes');
  await expect(sec.locator('.pchart svg')).toHaveAttribute('viewBox', '0 0 320 170');
  await expect(sec.locator('.pchart svg')).toHaveAttribute('width', '100%');
  await expect(sec.locator('.pchart-leyenda')).toHaveText('Los puntos huecos son periodos con menos de 3 partidas.');
  await expect(selector.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(sec.locator('.pchart-axis', { hasText: 'ene 26' })).toBeVisible();
  expect(seen.periods).toContain('month');
  await selector.nth(1).click();
  await expect(sec.locator('.pchart-axis', { hasText: '2026 T1' })).toBeVisible();
  await expect(sec.locator('.pchart figcaption')).toHaveText('% de puntos por trimestre');
  await expect(selector.nth(1)).toHaveAttribute('aria-pressed', 'true');
  expect(seen.periods).toContain('quarter');
  await expect(sec.locator('.pchart-axis', { hasText: 'ene 26' })).toHaveCount(0);

  // Tarjetas: Blancas y Negras, con sus dos porcentajes y lo que rindes sobre lo esperado.
  await expect(sec.locator('.rep-seccion h4')).toHaveText(['Blancas', 'Negras']);
  const italiana = sec.locator('.rep-card', { hasText: 'Italiana' });
  await expect(italiana).toContainText('60 %');
  await expect(italiana).toContainText('victorias');
  await expect(italiana).toContainText('90 %');
  await expect(italiana).toContainText('Precisión 90 %');
  await expect(italiana).toContainText('10 partidas'); 
  await expect(italiana.locator('.rinde-pill.pos')).toHaveText('+0,6 sobre lo esperado');
  // Tarjeta de 150 px de ancho exactos, en cualquier pantalla.
  expect(await italiana.evaluate((el) => el.getBoundingClientRect().width)).toBeCloseTo(150, 0);
  // Minigráfica: con dos meses, una línea dentro de un svg; el hueco de 28 px está siempre, con o sin línea.
  await expect(italiana.locator('.rep-card-mini svg polyline')).toHaveCount(1);
  await expect(italiana.locator('.rep-card-mini')).toHaveJSProperty('offsetHeight', 28);
  await expect(italiana.locator('.rep-card-mini svg')).toHaveAttribute('viewBox', '0 0 100 28');
  await expect(italiana.locator('.rep-card-mini svg polyline')).toHaveAttribute('points', '0,14 100,11.2');
  const siciliana = sec.locator('.rep-card', { hasText: 'Siciliana' });
  await expect(siciliana.locator('.rep-card-mini svg')).toHaveCount(0);
  await expect(siciliana.locator('.rep-card-mini')).toHaveJSProperty('offsetHeight', 28);
  await expect(siciliana.locator('.rinde-pill.neg')).toHaveText('-2,0 sobre lo esperado');
  // Deslizamiento lateral, sin ningún texto que lo diga
  const css = await sec.locator('.rep-cards').first().evaluate((el) => { const s = getComputedStyle(el); return { snap: s.scrollSnapType, overflowX: s.overflowX }; });
  expect(css.snap).toContain('x');
  expect(css.overflowX).toBe('auto');
  await expect(sec).not.toContainText(/desliza|arrastra/i);
  await expect(sec.locator('[aria-busy="true"]')).toHaveCount(0);

  // Tocar una tarjeta filtra por ese repertorio (el mismo filtro `repertoire`); volver a tocarla lo quita.
  await italiana.click();
  await expect(italiana).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => seen.summaryFilters.some((f) => f.repertoire === R1)).toBe(true);
  await italiana.click();
  await expect(italiana).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
});
