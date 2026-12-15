// Ajustes: el interruptor "Que mis partidas cuenten como repaso" está encendido por defecto, se apaga y se
// recuerda. Los ajustes no se suben a la cuenta de prueba y no hay partidas por aplicar.
import { test, expect, type Page } from '@playwright/test';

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

test('el interruptor de partidas como repaso empieza encendido, se apaga y se recuerda', async ({ page }) => {
  const writes = await stubRpc(page);
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Ajustes' }).first().click();
  const box = page.getByLabel('Que mis partidas cuenten como repaso');
  await expect(box).toBeVisible();
  await expect(box).toBeChecked();

  await box.uncheck();
  await expect(box).not.toBeChecked();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('tabiya-ajustes-estudio') ?? '{}').gamesCountAsReview)).toBe(false);
  await expect.poll(() => writes.some((w) => w.includes('gamesCountAsReview'))).toBe(true);

  await page.reload();
  await page.locator('button:visible', { hasText: 'Ajustes' }).first().click();
  await expect(page.getByLabel('Que mis partidas cuenten como repaso')).not.toBeChecked();

  await page.getByLabel('Que mis partidas cuenten como repaso').check();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('tabiya-ajustes-estudio') ?? '{}').gamesCountAsReview)).toBe(true);
});
