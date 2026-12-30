// Estudiar: hasta dónde se estudia (jugada o frecuencia) se ve y se cambia ahí mismo y cada repertorio lo recuerda.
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

test('se elige al estudiar, por jugada o por frecuencia con valor libre, y se recuerda', async ({ page }) => {
  await stub(page);
  await openStudy(page);
  const select = page.getByLabel('Estudias');
  await select.selectOption('depth');
  const depth = page.getByRole('textbox', { name: 'Jugada' });
  await depth.fill('7');
  await depth.press('Enter');

  await page.reload();
  await expect(page.getByLabel('Estudias')).toHaveValue('depth');
  await expect(depth).toHaveValue('7');

  await page.getByLabel('Estudias').selectOption('freq');
  const share = page.getByRole('textbox', { name: 'Frecuencia mínima en %' });
  await share.fill('1,5');
  await share.press('Enter');
  await expect(share).toHaveValue('1,5');
});
