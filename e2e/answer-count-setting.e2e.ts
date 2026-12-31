// Ajustes: la línea "Has llegado X veces, aciertas Y %" tras responder empieza encendida y se puede apagar.
import { test, expect, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

async function stubRpc(page: Page) {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const writes: string[] = [];
  await page.route(/\/rest\/v1\/rpc\/(set_user_setting|games_to_review)/, (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    if (req.url().includes('set_user_setting')) writes.push(req.postData() ?? '');
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: req.url().includes('games_to_review') ? '[]' : 'null' });
  });
  return writes;
}

test('el interruptor de veces y aciertas tras responder empieza encendido y se apaga', async ({ page }) => {
  const writes = await stubRpc(page);
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await page.route(/\/rest\/v1\/user_settings/, (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '{"data":{}}' });
  });
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Ajustes' }).first().click();
  await page.locator('.settings-tabs').getByRole('button', { name: 'Estudio', exact: true }).click();
  const box = page.getByLabel('Ver tras responder cuántas veces has llegado a la jugada');
  await expect(box).toBeVisible();
  await expect(box).toBeChecked();

  await box.uncheck();
  await expect(box).not.toBeChecked();
  await expect.poll(() => writes.some((w) => w.includes('showAnswerCount'))).toBe(true);
});
