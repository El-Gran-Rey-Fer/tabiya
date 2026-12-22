// Conseguir más repertorios: tiene su dirección, sale en la navegación, enseña los 6 estudios de Andrés y sus filtros.
import { test, expect, type Page } from '@playwright/test';

const cards = (page: Page) => page.getByTestId('curso');
const boton = (page: Page, nombre: string) => page.getByRole('button', { name: nombre, exact: false }).first();

test('/get-more enseña las 6 tarjetas de Andrés, su promoción y el enlace a Lichess', async ({ page }) => {
  await page.goto('/get-more');
  await expect(page.getByRole('heading', { name: 'Conseguir repertorios' })).toBeVisible();
  await expect(cards(page)).toHaveCount(6);
  const links = page.locator('a[href="https://www.ajedrezguerrero.com/academia"], a[href="https://www.ajedrezguerrero.com/cursos"]');
  await expect(links).toHaveCount(2);
  await expect(page.locator('a[href="https://lichess.org/study"]')).toBeVisible();
});

test('la navegación lleva a /get-more', async ({ page }) => {
  await page.goto('/repertoires');
  await page.locator('button:visible', { hasText: 'Conseguir repertorios' }).first().click();
  await expect(page).toHaveURL(/\/get-more$/);
  await expect(cards(page)).toHaveCount(6);
});

test('Negras deja 4 tarjetas y Negras con contra 1.e4 deja 3', async ({ page }) => {
  await page.goto('/get-more');
  await boton(page, 'Negras').click();
  await expect(cards(page)).toHaveCount(4);
  await page.getByRole('button', { name: 'Apertura' }).click();
  await page.getByRole('button', { name: 'Contra 1.e4' }).click();
  await expect(cards(page)).toHaveCount(3);
});

test('la búsqueda sin tildes encuentra la Española', async ({ page }) => {
  await page.goto('/get-more');
  await page.getByRole('searchbox').fill('espanola');
  await expect(cards(page)).toHaveCount(1);
  await expect(page.getByText('Cómo enfrentar la Apertura Española')).toBeVisible();
});

test('solo Lichess quita tarjetas y destacado, y Borrar filtros vuelve a 6', async ({ page }) => {
  await page.goto('/get-more');
  await expect(page.getByText('Destacado').first()).toBeVisible();
  await page.getByRole('button', { name: 'Creador' }).click();
  await page.getByRole('button', { name: 'Lichess' }).click();
  await expect(cards(page)).toHaveCount(0);
  await expect(page.getByText('Destacado')).toHaveCount(0);
  await expect(page.locator('a[href="https://lichess.org/study"]')).toBeVisible();
  await page.getByRole('button', { name: 'Borrar filtros' }).first().click();
  await expect(cards(page)).toHaveCount(6);
});
