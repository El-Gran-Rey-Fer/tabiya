// Cada pantalla tiene su dirección: Atrás/Adelante, recargar una URL profunda y el logo.
import { test, expect, type Page } from '@playwright/test';

const nav = (page: Page, name: string) => page.locator('button:visible', { hasText: name }).first();
const brand = (page: Page) => page.locator('a.brand:visible').first();

async function openFirstRepertoire(page: Page) {
  await page.goto('/repertorios');
  const item = page.locator('.rep-item').first();
  await expect(item).toBeVisible();
  await item.click();
  await expect(page.locator('.cg-wrap').first()).toBeVisible();
  await expect(page).toHaveURL(/\/repertorios\/[^/]+$/);
}

test('la raíz y una ruta desconocida llevan a Mis repertorios', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/repertorios$/);
  await expect(page.locator('.library').first()).toBeVisible();
  await page.goto('/esta-ruta-no-existe');
  await expect(page).toHaveURL(/\/repertorios$/);
  await expect(page.locator('.library').first()).toBeVisible();
});

test('Atrás desde un repertorio vuelve a Mis repertorios, y Adelante lo reabre', async ({ page }) => {
  await openFirstRepertoire(page);
  const url = page.url();
  await page.goBack();
  await expect(page).toHaveURL(/\/repertorios$/);
  await expect(page.locator('.library').first()).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(url);
  await expect(page.locator('.cg-wrap').first()).toBeVisible();
});

test('recargar la dirección de un repertorio lo abre', async ({ page }) => {
  await openFirstRepertoire(page);
  const url = page.url();
  await page.reload();
  await expect(page).toHaveURL(url);
  await expect(page.locator('.cg-wrap').first()).toBeVisible();
  await expect(page.locator('.tree')).toBeVisible();
});

test('estadísticas del repertorio tienen su dirección y Atrás vuelve al árbol', async ({ page }) => {
  await openFirstRepertoire(page);
  const tree = page.url();
  await page.locator('.rep-header button:visible', { hasText: 'Estadísticas' }).first().click();
  await expect(page).toHaveURL(`${tree}/estadisticas`);
  await page.reload();
  await expect(page).toHaveURL(`${tree}/estadisticas`);
  await expect(page.locator('.rep-header h2', { hasText: 'Estadísticas' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(tree);
});

test('las secciones tienen su dirección y recargar las conserva', async ({ page }) => {
  await page.goto('/repertorios');
  await nav(page, 'Ajustes').click();
  await expect(page).toHaveURL(/\/ajustes$/);
  await page.reload();
  await expect(page.locator('.settings')).toBeVisible();
  await nav(page, 'Estadísticas').click();
  await expect(page).toHaveURL(/\/estadisticas$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/ajustes$/);
  await expect(page.locator('.settings')).toBeVisible();
});

test('el logo lleva a Mis repertorios', async ({ page }) => {
  await openFirstRepertoire(page);
  await brand(page).click();
  await expect(page).toHaveURL(/\/repertorios$/);
  await expect(page.locator('.library').first()).toBeVisible();
  await nav(page, 'Ajustes').click();
  await brand(page).click();
  await expect(page).toHaveURL(/\/repertorios$/);
});
