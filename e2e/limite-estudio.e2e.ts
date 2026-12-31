// Estudiar: hasta dónde se estudia (jugada o frecuencia) es un solo valor, visible en Ajustes y al estudiar, sin teclado.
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

test('el mismo valor en Ajustes y al estudiar, por jugada o por frecuencia, sin teclado', async ({ page }) => {
  await stub(page);
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Ajustes' }).first().click();
  await page.locator('.settings-tabs').getByRole('button', { name: 'Estudio', exact: true }).click();
  await page.getByRole('button', { name: '8', exact: true }).click();
  await page.getByRole('button', { name: 'Menos' }).click();
  await expect(page.locator('.limit-control output')).toHaveText('7');
  await expect(page.locator(".limit-count")).toContainText(/Entran? [\d\s.]+ de [\d\s.]+ jugadas tuyas \([\d,.]+\s?%\)/);

  await openStudy(page);
  await page.getByRole('button', { name: 'Estudias hasta la jugada 7' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'Por frecuencia' }).click();
  await dialog.getByRole('button', { name: '1 %', exact: true }).click();
  await dialog.getByRole('button', { name: 'Más' }).click();
  await dialog.getByRole('button', { name: 'Listo' }).click();
  await expect(page.getByRole('button', { name: 'Estudias lo que sale en el 1,5 % o más' })).toBeVisible();

  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Ajustes' }).first().click();
  await page.locator('.settings-tabs').getByRole('button', { name: 'Estudio', exact: true }).click();
  await expect(page.locator('.limit-control output')).toHaveText('1,5 %');
});
