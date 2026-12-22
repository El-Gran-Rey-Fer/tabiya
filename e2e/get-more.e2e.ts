// Conseguir más repertorios: tiene su dirección, sale en la navegación y enseña los 6 estudios de Andrés.
import { test, expect } from '@playwright/test';

test('/get-more enseña las 6 tarjetas de Andrés, su promoción y el enlace a Lichess', async ({ page }) => {
  await page.goto('/get-more');
  await expect(page.getByRole('heading', { name: 'Conseguir repertorios' })).toBeVisible();
  await expect(page.getByTestId('curso')).toHaveCount(6);
  const links = page.locator('a[href="https://www.ajedrezguerrero.com/academia"], a[href="https://www.ajedrezguerrero.com/cursos"]');
  await expect(links).toHaveCount(2);
  await expect(page.locator('a[href="https://lichess.org/study"]')).toBeVisible();
});

test('la navegación lleva a /get-more', async ({ page }) => {
  await page.goto('/repertoires');
  await page.locator('button:visible', { hasText: 'Conseguir repertorios' }).first().click();
  await expect(page).toHaveURL(/\/get-more$/);
  await expect(page.getByTestId('curso')).toHaveCount(6);
});
