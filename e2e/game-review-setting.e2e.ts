// Settings: the "Count my games as review" switch is on by default, turns off, and back on.
// Settings are not saved to the test account, and there are no games to apply.
import { test, expect, type Page } from '@playwright/test';

// Esta prueba parte de cero: sin ajustes guardados, para ver el valor por defecto.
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

test('el interruptor de partidas como repaso empieza encendido, se apaga y se vuelve a encender', async ({ page }) => {
  const writes = await stubRpc(page);
  // Al entrar se leen los ajustes de la cuenta: aquí no hay ninguno guardado, así que no pisan la casilla.
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await page.route(/\/rest\/v1\/user_settings/, (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '{"data":{}}' });
  });
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Ajustes' }).first().click();
  await page.locator('.settings-tabs').getByRole('button', { name: 'Partidas', exact: true }).click();
  const box = page.getByLabel('Que mis partidas cuenten como repaso');
  await expect(box).toBeVisible();
  await expect(box).toBeChecked();

  await box.uncheck();
  await expect(box).not.toBeChecked();
  await expect.poll(() => writes.some((w) => w.includes('gamesCountAsReview'))).toBe(true);

  await box.check();
  await expect(box).toBeChecked();
  await expect.poll(() => writes.filter((w) => w.includes('gamesCountAsReview')).length).toBeGreaterThan(1);
});

test('con partidas por aplicar y un fallo, Ajustes muestra cuántas faltan y que se reintentará', async ({ page }) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await page.route(/\/rest\/v1\/rpc\/(set_user_setting|games_to_review|games_review_pending_count)/, (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    if (req.url().includes('games_review_pending_count')) return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '1234' });
    if (req.url().includes('games_to_review')) return route.fulfill({ status: 400, headers: cors, contentType: 'application/json', body: '{"message":"fallo"}' });
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: 'null' });
  });
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Ajustes' }).first().click();
  await page.locator('.settings-tabs').getByRole('button', { name: 'Partidas', exact: true }).click();
  await page.getByLabel('Que mis partidas cuenten como repaso').check();
  await expect(page.getByText('Partidas aplicadas a tu repaso: 0 %')).toBeVisible();
  await expect(page.getByText('No se pudo seguir. Se reintentará.')).toBeVisible();
});
