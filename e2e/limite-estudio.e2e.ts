// Estudiar: "Estudias hasta…" se ve y se cambia ahí mismo, cada repertorio guarda lo suyo y Ajustes tiene el general.
// El repertorio es el primero de la cuenta de prueba; ni los ajustes ni los repasos se suben.
import { test, expect, type Page } from '@playwright/test';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

async function stub(page: Page) {
  await page.route(/\/rest\/v1\/(user_settings|rpc\/set_user_setting|rpc\/save_(move_)?review)/, (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: req.url().includes('user_settings') ? '{"data":{}}' : 'null' });
  });
}

async function openStudy(page: Page) {
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Repertorios' }).first().click();
  await page.locator('.rep-item').first().click();
  await page.getByRole('button', { name: 'Estudiar', exact: true }).first().click();
}

test('el valor general sale al estudiar y el de un repertorio se guarda aparte', async ({ page }) => {
  await stub(page);
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Ajustes' }).first().click();
  await page.getByLabel('Estudias').selectOption('depth:8');

  await openStudy(page);
  const select = page.getByLabel('Estudias');
  await expect(select).toHaveValue('depth:8');
  await select.selectOption('depth:4');

  await page.reload();
  await expect(page.getByLabel('Estudias')).toHaveValue('depth:4');
  await page.getByLabel('Estudias').selectOption('general');
  await expect(page.getByLabel('Estudias')).toHaveValue('depth:8');
});
