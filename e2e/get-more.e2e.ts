// Conseguir más repertorios: tiene su dirección, sale en la navegación, enseña los 5 estudios de Andrés y los 4 recomendados de Lichess, sus pestañas de creador y sus filtros.
import { test, expect, type Page } from '@playwright/test';

const cards = (page: Page) => page.getByTestId('curso');
const boton = (page: Page, nombre: string) => page.getByRole('button', { name: nombre, exact: false }).first();

test('/get-more enseña las tarjetas de Andrés y de Lichess, su cabecera con los enlaces grandes', async ({ page }) => {
  await page.goto('/get-more');
  await expect(page.getByRole('heading', { name: 'Conseguir repertorios' })).toBeVisible();
  await expect(cards(page)).toHaveCount(9);
  const links = page.locator('a[href="https://www.ajedrezguerrero.com/academia"], a[href="https://www.ajedrezguerrero.com/cursos"]');
  await expect(links).toHaveCount(2);
  await expect(page.getByRole('link', { name: 'Academia →' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cursos →' })).toBeVisible();
});

test('la pestaña Lichess enseña los estudios recomendados con su autor y el enlace para buscar más', async ({ page }) => {
  await page.goto('/get-more');
  await page.getByRole('button', { name: 'Lichess' }).first().click();
  await expect(cards(page)).toHaveCount(4);
  await expect(page.getByText('Estudio de Derrick1Rose')).toBeVisible();
  await expect(page.locator('a[href="https://lichess.org/study/OAlZZKi1"]')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Buscar en Lichess →' })).toBeVisible();
  await page.getByRole('button', { name: 'Todos', exact: true }).click();
  await expect(cards(page)).toHaveCount(9);
});

test('la pestaña de Ajedrez Guerrero deja solo sus tarjetas', async ({ page }) => {
  await page.goto('/get-more');
  await page.getByRole('button', { name: 'Ajedrez Guerrero' }).click();
  await expect(cards(page)).toHaveCount(5);
  await expect(page.getByRole('heading', { name: 'Andrés Guerrero' })).toBeVisible();
});

test('la navegación lleva a /get-more', async ({ page }) => {
  await page.goto('/repertoires');
  await page.locator('button:visible', { hasText: 'Conseguir repertorios' }).first().click();
  await expect(page).toHaveURL(/\/get-more$/);
  await expect(cards(page)).toHaveCount(9);
});

test('Negras deja 5 tarjetas y Negras con contra 1.e4 deja 3', async ({ page }) => {
  await page.goto('/get-more');
  await boton(page, 'Negras').click();
  await expect(cards(page)).toHaveCount(5);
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

test('en 360 px la página no tiene scroll horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/get-more');
  await expect(cards(page)).toHaveCount(9);
  const ancho = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(ancho).toBeLessThanOrEqual(360);
});
