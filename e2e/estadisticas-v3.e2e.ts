// Estadísticas v3, parte 1: "Cómo salen tus partidas del libro" y "Tu evolución". Las RPC se simulan
// (la cuenta de prueba puede no tener partidas) y se mira en un móvil de 375 px.
import { test, expect, type Page } from '@playwright/test';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const SUMMARY = { total: { games: 100 }, stale: false, seasons: [] };
const SPLIT = [
  { key: 'end', games: 50, win: 30, draw: 10, loss: 10 },
  { key: 'gap', games: 30, win: 12, draw: 6, loss: 12 },
  { key: 'mine', games: 20, win: 4, draw: 2, loss: 14 },
];
const prog = (keys: string[]) => keys.map((key, i) => ({
  key, games: 20 + i, end_pct: 40 + i * 5, gap_pct: 35 - i * 2, mine_pct: 25 - i * 3, book_plies: 10, win: 10, draw: 5, loss: 5,
}));
const MONTHS = prog(['2026-08', '2026-09', '2026-10', '2026-11']);
const QUARTERS = prog(['2026-1', '2026-2', '2026-3']);

async function stub(page: Page) {
  const periods: string[] = [];
  await page.route(/\/rest\/v1\/rpc\/(stats_summary|stats_progress|stats_exit_split)/, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    const name = /rpc\/([a-z_]+)/.exec(req.url())![1];
    let body: unknown = SUMMARY;
    if (name === 'stats_exit_split') body = SPLIT;
    if (name === 'stats_progress') {
      const p = JSON.parse(req.postData() ?? '{}').p_period as string;
      periods.push(p);
      body = p === 'quarter' ? QUARTERS : MONTHS;
    }
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return periods;
}

test('Estadísticas v3: filas de salida, evolución en minigráficas y cambio a Trimestre (móvil)', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const periods = await stub(page);
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Estadísticas' }).first().click();
  const sec = page.locator('.global-stats');

  await expect(sec.locator('h3:text-is("Cómo salen tus partidas del libro")')).toBeVisible({ timeout: 30_000 });
  await expect(sec.locator('h3:text-is("Tu evolución")')).toBeVisible();

  // Bloque 1: tres filas, en orden, con % de partidas (suman 100) y % de puntos (tablas medio punto)
  const filas = sec.locator('.salida-fila');
  await expect(filas).toHaveCount(3);
  await expect(filas.nth(0)).toContainText('Llegas al final');
  await expect(filas.nth(1)).toContainText('Se sale el rival');
  await expect(filas.nth(2)).toContainText('Te sales tú');
  await expect(filas.nth(0)).toContainText('50 % de partidas');
  await expect(filas.nth(0)).toContainText('70 % de puntos');
  await expect(filas.nth(2)).toContainText('25 % de puntos');
  await expect(filas.nth(0).locator('.stackbar')).toBeVisible();

  // Bloque 2: Mes por defecto, tres minigráficas con el último valor a la derecha
  await expect(sec.getByRole('button', { name: 'Mes', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const minis = sec.locator('.pmini');
  await expect(minis).toHaveCount(3);
  // En móvil (375 px) cada gráfica ocupa el ancho entero, apilada, para que se lea bien
  const anchos = await minis.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().width)));
  for (const w of anchos) expect(w).toBeGreaterThan(280);
  await expect(minis.nth(0)).toContainText('Llegas al final');
  await expect(minis.nth(0).locator('.pmini-val')).toHaveText('55 %');
  expect(periods[0]).toBe('month');

  await sec.getByRole('button', { name: 'Trimestre', exact: true }).click();
  await expect(sec.getByRole('button', { name: 'Trimestre', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(minis.nth(0).locator('.pmini-val')).toHaveText('50 %'); // 3 trimestres: 40, 45, 50
  await expect(minis).toHaveCount(3);
  expect(periods).toContain('quarter');

  // Legible a 375 px: sin desplazamiento lateral
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(wide).toBe(false);
});
