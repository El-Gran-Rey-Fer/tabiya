// Ajustes en subpestañas: cada una tiene su dirección, recargar la conserva, Atrás sale de Ajustes y en móvil no hay desplazamiento lateral.
import { test, expect, type Page } from '@playwright/test';

const nav = (page: Page, name: string) => page.locator('button:visible', { hasText: name }).first();
const pestana = (page: Page, name: string) => page.locator('.settings-tabs').getByRole('button', { name, exact: true });

test('cada subpestaña tiene su dirección, recargar la conserva y Atrás sale de Ajustes', async ({ page }) => {
  await page.goto('/repertoires');
  await nav(page, 'Ajustes').click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(pestana(page, 'General')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Notación de las piezas')).toBeVisible();

  await pestana(page, 'Partidas').click();
  await expect(page).toHaveURL(/\/settings\/partidas$/);
  await expect(page.locator('.settings .games')).toBeVisible();
  await expect(page.getByText('Notación de las piezas')).toHaveCount(0);

  await pestana(page, 'Estudio').click();
  await expect(page).toHaveURL(/\/settings\/estudio$/);
  await expect(page.locator('.limit-control')).toBeVisible();

  await page.reload();
  await expect(page).toHaveURL(/\/settings\/estudio$/);
  await expect(pestana(page, 'Estudio')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.limit-control')).toBeVisible();

  // Cambiar de subpestaña no añade entradas: Atrás vuelve a la pantalla de antes.
  await page.goBack();
  await expect(page).toHaveURL(/\/repertoires$/);
  await expect(page.locator('.library').first()).toBeVisible();
});

test('en móvil cada subpestaña cabe sin desplazamiento horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await nav(page, 'Ajustes').click();
  for (const nombre of ['General', 'Estudio', 'Partidas', 'Cuenta']) {
    await pestana(page, nombre).click();
    await expect(pestana(page, nombre)).toHaveAttribute('aria-pressed', 'true');
    const desbordada = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(desbordada, nombre).toBe(false);
  }
});
