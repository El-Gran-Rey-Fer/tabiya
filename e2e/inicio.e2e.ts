import { expect, test } from '@playwright/test';

// Clave de src/lib/useSession.ts: evita la entrada automática con la cuenta de prueba en esta pestaña.
const NO_AUTO = 'tabiya-sin-entrada-automatica';

test.beforeEach(async ({ page }) => {
  await page.addInitScript((key) => sessionStorage.setItem(key, '1'), NO_AUTO);
});

// Sin sesión se ve la página de presentación: H1, tableros de Lichess y el formulario de entrar.
test('la página sin cuenta se ve completa y sin desplazamiento lateral', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Descubre dónde');
  await expect(page.locator('cg-board').first()).toBeVisible();
  const ancho = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(ancho[0]).toBeLessThanOrEqual(ancho[1]);
});

test('la nota del formulario se distingue del fondo', async ({ page }) => {
  await page.goto('/');
  const nota = page.locator('.inicio-cierre .login-note');
  await expect(nota).toBeVisible();
  const colores = await nota.evaluate((el) => {
    const fondo = getComputedStyle(el.closest('.login-card')!).backgroundColor;
    return [getComputedStyle(el).color, fondo];
  });
  expect(colores[0]).not.toBe(colores[1]);
});

test('la línea jugable acepta la del libro y rechaza otra', async ({ page }) => {
  await page.goto('/');
  const tablero = page.locator('#pruebalo cg-board');
  await expect(tablero).toBeVisible();
  await tablero.scrollIntoViewIfNeeded();
  // Tablero orientado a blancas: f3 está en la columna 6 desde la izquierda, fila 6 desde arriba.
  const casilla = (sq: string) => {
    const col = 'abcdefgh'.indexOf(sq[0]);
    const fila = 8 - Number(sq[1]);
    return { x: (col + 0.5) / 8, y: (fila + 0.5) / 8 };
  };
  const clic = async (sq: string) => {
    const box = (await tablero.boundingBox())!;
    const { x, y } = casilla(sq);
    await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
  };
  await clic('b1');
  await clic('c3');
  await expect(page.locator('#pruebalo .inicio-estado')).toHaveText('Esa no es. Prueba otra vez.');
  await clic('f3');
  await clic('g5');
  await expect(page.locator('#pruebalo .inicio-estado')).toHaveText('4.Cg5: Bien. Caballo y alfil apuntan a f7.');
});
