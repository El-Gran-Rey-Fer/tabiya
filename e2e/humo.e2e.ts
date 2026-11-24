// Pruebas de humo: lo básico de cada pantalla sigue funcionando. Se pasan solas
// en cada vista previa (ver .github/workflows/pruebas.yml). Usan la cuenta de
// prueba de la base de datos de pruebas, que tiene al menos un repertorio.
import { test, expect, type Page } from '@playwright/test';

/** Errores de JavaScript de la página: cualquiera hace fallar la prueba. */
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

/** Botón de la navegación (lateral en ordenador, abajo en el móvil). */
const nav = (page: Page, name: string) => page.locator('button:visible', { hasText: name }).first();

async function openFirstRepertoire(page: Page) {
  await nav(page, 'Repertorios').click();
  const item = page.locator('.rep-item').first();
  await expect(item).toBeVisible();
  await item.click();
  await expect(page.locator('.cg-wrap').first()).toBeVisible();
}

test('arranca y entra con la cuenta de prueba', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await expect(nav(page, 'Repertorios')).toBeVisible();
  await expect(page.locator('.today-date, .welcome').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('abre un repertorio con su árbol y su tablero', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await openFirstRepertoire(page);
  await expect(page.locator('.tree')).toBeVisible();
  await expect(page.locator('.tree')).toContainText(/1\./);
  expect(errors).toEqual([]);
});

test('cada jugada del árbol tiene su menú (promover, ⭐, sin estudiar, borrar, copiar)', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await openFirstRepertoire(page);
  // Sin tocar nada: se abre y se cierra.
  const move = page.locator('.tree .tree-move').nth(1);
  if (test.info().project.name === 'movil') {
    // Mantener pulsado con el dedo.
    const box = (await move.boundingBox())!;
    await move.dispatchEvent('pointerdown', { pointerType: 'touch', clientX: box.x + 5, clientY: box.y + 5, isPrimary: true });
    await page.waitForTimeout(800);
  } else {
    await move.click({ button: 'right' });
  }
  await expect(page.locator('.move-menu')).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Copiar línea' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Borrar desde esta jugada' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /importante/ })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /estudiar esta rama/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.move-menu')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('el estudio arranca y pide una jugada', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await openFirstRepertoire(page);
  await page.getByRole('button', { name: 'Estudiar', exact: true }).click();
  // Sin jugar nada: no cambia el progreso de la cuenta de prueba.
  await expect(page.locator('.study-ask')).toBeVisible();
  await expect(page.locator('.study .cg-wrap')).toBeVisible();
  await page.locator('.study-exit').click(); // no el "Salir" de la cuenta
  await expect(page.locator('.tree')).toBeVisible();
  expect(errors).toEqual([]);
});

test('las estadísticas de un repertorio se abren', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await openFirstRepertoire(page);
  await page.locator('button:visible', { hasText: 'Estadísticas' }).first().click();
  await expect(page.locator('section.stats h3').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('partidas carga (lista o aviso de vacío)', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await nav(page, 'Partidas').click();
  await expect(page.locator('.games h2')).toBeVisible();
  await expect(page.locator('.games-list, .games > p.muted').last()).toBeVisible();
  await expect(page.locator('.games-loading')).toHaveCount(0, { timeout: 30_000 });
  expect(errors).toEqual([]);
});

test('los ajustes van con la cuenta: se ven en otro dispositivo', async ({ page, browser }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await nav(page, 'Ajustes').click();
  await page.getByRole('radio', { name: /Española/ }).click();
  await page.waitForTimeout(2000); // a que se suba
  // Otro "dispositivo": sin nada guardado en el navegador.
  const other = await browser.newContext();
  const p2 = await other.newPage();
  await p2.goto('/');
  await nav(p2, 'Ajustes').click();
  await expect(p2.getByRole('radio', { name: /Española/ })).toHaveAttribute('aria-checked', 'true');
  // Se deja como estaba.
  await p2.getByRole('radio', { name: /Inglesa/ }).click();
  await p2.waitForTimeout(2000);
  await other.close();
  expect(errors).toEqual([]);
});

test('estadísticas carga (con o sin partidas)', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await nav(page, 'Estadísticas').click();
  await expect(page.locator('.global-stats h2')).toBeVisible();
  await expect(page.locator('.global-stats h3, .global-stats p.muted').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.global-stats .error')).toHaveCount(0);
  expect(errors).toEqual([]);
});
