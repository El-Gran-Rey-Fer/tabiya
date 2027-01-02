// Statistics screens: the Study and Games tabs. The RPC calls are mocked (the test account may have no data).
// Checks the numbers, the color filter, the two chart pickers, and the empty and error states on a 375 px phone.
import { test, expect, type Page } from '@playwright/test';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const R1 = '10000000-0000-0000-0000-000000000001';
const R2 = '10000000-0000-0000-0000-000000000002';
const EPD = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq -';
const KEYS = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01'];
const months = (values: Record<string, number>) => ({ keys: KEYS, rows: [null, R1, R2].flatMap((rep) => KEYS.map((key, i) => ({ rep, key, ...values, learned: 10 + i }))) });

function stubs(over: { total_games?: number; fail?: string } = {}) {
  const calls: string[] = [];
  const table: Record<string, (p: Record<string, unknown>) => unknown> = {
    exits_stale: () => false,
    study_overview: () => ({
      global: { total: 200, learned: 100, learning: 40, new: 60, due: 7, ret_n: 80, ret_pct: 90 },
      reps: [
        { id: R1, name: 'Italiana', color: 'white', total: 120, learned: 84, learning: 20, new: 16, due: 5, ret_n: 40, ret_pct: 92 },
        { id: R2, name: 'Caro-Kann', color: 'black', total: 80, learned: 16, learning: 20, new: 44, due: 2, ret_n: 40, ret_pct: 80 },
      ],
    }),
    study_months: () => months({}),
    study_head: () => ({ total: 80, learned: 16, learning: 20, new: 44, ret_pct: 80 }),
    study_branches: () => [{ rep: R1, rep_name: 'Italiana', epd: 'x', name: 'Italiana principal', total: 50, learned: 30, learning: 10, new: 10 }],
    rep_key_positions: () => [{ rep_id: R1, color: 'white', key_epd: EPD }, { rep_id: R2, color: 'black', key_epd: EPD }],
    games_overview: () => ({
      total_games: over.total_games ?? 100,
      global: { games: 100, ac_pct: 78, cob_pct: 72, lle: 8 },
      reps: [
        { id: R1, name: 'Italiana', color: 'white', games: 60, ac_pct: 85, cob_pct: 78, lle: 11, dep: 16 },
        { id: R2, name: 'Caro-Kann', color: 'black', games: 40, ac_pct: 66, cob_pct: 61, lle: 7, dep: 14 },
      ],
    }),
    games_months: () => months({ games: 20, ok: 15 }),
    games_rep_summary: () => ({
      recent: true,
      total: { games: 100, end: 34, gap: 41, mine: 25 },
      reps: [
        { id: R1, name: 'Italiana', color: 'white', key_epd: EPD, games: 60, end: 20, gap: 25, mine: 15, n_elo: 60, pts: 24, exp: 30 },
        { id: R2, name: 'Caro-Kann', color: 'black', key_epd: EPD, games: 40, end: 14, gap: 16, mine: 10, n_elo: 10, pts: 5, exp: 5 },
      ],
      branches: [],
    }),
    games_leaks: () => ({ mine: [], gap: [] }),
  };
  return { calls, table, fail: over.fail };
}

async function stub(page: Page, over?: Parameters<typeof stubs>[0]) {
  const s = stubs(over);
  await page.route(/\/rest\/v1\/rpc\/(exits_stale|study_|games_|rep_key)/, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    const name = /rpc\/([a-z_]+)/.exec(req.url())![1];
    s.calls.push(`${name}:${req.postData() ?? ''}`);
    if (s.fail === name) return route.fulfill({ status: 500, headers: cors, contentType: 'application/json', body: JSON.stringify({ message: 'boom' }) });
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(s.table[name]?.(JSON.parse(req.postData() ?? '{}')) ?? null) });
  });
  return s;
}

const abrir = async (page: Page) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Estadísticas' }).first().click();
  return page.locator('.global-stats');
};

test('Estudio: aprendidas, repertorios por color y la gráfica con comparar', async ({ page }) => {
  const s = await stub(page);
  const sec = await abrir(page);
  await sec.getByRole('button', { name: 'Estudio', exact: true }).click();
  await expect(sec.locator('.aprendido')).toContainText('100 de 200 jugadas aprendidas', { timeout: 30_000 });
  await expect(sec.locator('.aprendido')).toContainText('90% de aciertos al repasar');
  await expect(sec.locator('.ficha')).toHaveCount(2);
  await expect(sec.locator('.ficha').first()).toContainText('84 de 120');
  await expect(sec.locator('.ficha').first()).toContainText('92% de aciertos');
  await expect(sec.locator('svg.chart')).toBeVisible();
  await sec.getByRole('combobox', { name: 'Comparar' }).selectOption(R1);
  await expect(sec.locator('svg.chart path')).toHaveCount(2);
  await sec.getByRole('button', { name: 'Negras', exact: true }).click();
  await expect(sec.locator('.aprendido')).toContainText('16 de 80');
  await expect(sec.locator('.ficha')).toHaveCount(1);
  await expect(sec.locator('.ficha')).toContainText('Caro-Kann');
  await expect.poll(() => s.calls.some((c) => c.startsWith('study_months') && c.includes('black'))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('Partidas: la cabecera, dónde pierdes puntos y los repertorios', async ({ page }) => {
  await stub(page);
  const sec = await abrir(page);
  await sec.getByRole('button', { name: 'Partidas', exact: true }).click();
  await expect(sec.locator('.panel .frase')).toHaveText('En 4 de cada 10 partidas, el rival juega algo que no tienes.', { timeout: 30_000 });
  await expect(sec.locator('.panel .tri b')).toHaveText(['34%', '41%', '25%']);
  await expect(sec.getByRole('heading', { name: 'Dónde pierdes puntos' })).toBeVisible();
  await expect(sec.locator('.ficha')).toHaveCount(2);
  await expect(sec.locator('.ficha').first()).toContainText('\u221270 Elo');
  await expect(sec.locator('.ficha').nth(1)).toContainText('Pocas partidas');
  await expect(sec.getByRole('heading', { name: 'Partidas sin salirte tú' })).toBeVisible();
  await expect(sec.locator('svg.chart')).toContainText('75%');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('Partidas sin partidas: estado vacío; si una carga falla: "Sin datos", nunca un cero', async ({ page }) => {
  await stub(page, { total_games: 0 });
  const sec = await abrir(page);
  await sec.getByRole('button', { name: 'Partidas', exact: true }).click();
  await expect(sec.getByText('Aún no hay partidas')).toBeVisible({ timeout: 30_000 });
  await expect(sec.getByRole('button', { name: 'Importar partidas' })).toBeVisible();
});

test('Estudio: si falla la carga sale "Sin datos" y se puede reintentar', async ({ page }) => {
  await stub(page, { fail: 'study_overview' });
  const sec = await abrir(page);
  await sec.getByRole('button', { name: 'Estudio', exact: true }).click();
  await expect(sec.getByText('Sin datos')).toBeVisible({ timeout: 30_000 });
  await expect(sec.getByRole('button', { name: 'Reintentar' })).toBeVisible();
  await expect(sec.locator('.aprendido')).toHaveCount(0);
});
