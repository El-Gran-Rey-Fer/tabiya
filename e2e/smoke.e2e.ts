// Smoke tests: the basics of every screen still work. They run on every preview deployment
// (see .github/workflows/pruebas.yml). They use the test account, which has at least one repertoire.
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
  await expect(page.locator('.today').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('Inicio está en el menú y Mis repertorios trae "Repasar todo"', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await expect(nav(page, 'Inicio')).toBeVisible();
  await nav(page, 'Repertorios').click();
  await expect(page.locator('.library').first()).toBeVisible();
  await expect(page.locator('.library-practice button:visible', { hasText: 'Repasar todo' })).toBeVisible();
  await expect(page.locator('.library-practice button:visible', { hasText: 'Aprender nuevas' })).toBeVisible();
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
    // Al soltar, el móvil toca lo que queda debajo: el menú no se debe cerrar por eso.
    await move.dispatchEvent('pointerup', { pointerType: 'touch', clientX: box.x + 5, clientY: box.y + 5, isPrimary: true });
    await page.mouse.click(box.x + 5, box.y + 5);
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

test('el árbol tiene el botón de ordenar por Lichess', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await openFirstRepertoire(page);
  // Solo se comprueba que está; se activa cuando terminan de llegar los datos de Lichess.
  await expect(page.getByRole('button', { name: 'Ordenar por frecuencia' })).toBeVisible();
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

/**
 * Estadísticas: la del menú y la de un repertorio son las mismas pantallas (Estudio y Partidas) y el mismo cálculo.
 * Cargan (con partidas o sin ellas), no sale ningún error y la evolución responde al cambio de periodo.
 */
async function expectStatsWork(page: Page, root: string, errors: string[], consoleErrors: string[] = []) {
  const sec = page.locator(root);
  const ok = await sec.locator('h2#h-erep, .empty').first().waitFor({ timeout: 30_000 }).then(() => true, () => false);
  const shown = (await sec.innerText().catch(() => '')).slice(0, 400).replace(/\s+/g, ' ');
  expect(ok, `Estudio no termina de cargar. Se ve: «${shown}». Errores: ${[...errors, ...consoleErrors].join(' | ')}`).toBe(true);
  await sec.getByRole('button', { name: 'Partidas', exact: true }).click();
  const part = await sec.locator('h2#h-srep, h2#h-ep, .empty').first().waitFor({ timeout: 30_000 }).then(() => true, () => false);
  expect(part, `Partidas no termina de cargar. Se ve: «${(await sec.innerText().catch(() => '')).slice(0, 400).replace(/\s+/g, ' ')}»`).toBe(true);
  const trimestre = sec.getByRole('button', { name: 'Trimestre', exact: true });
  if (await trimestre.count()) await trimestre.click();
  // El árbol de calor se pide al entrar en pantalla: hay que bajar hasta él para que termine de cargar.
  const arbol = sec.locator('#h-tree');
  if (await arbol.count()) await arbol.scrollIntoViewIfNeeded();
  await expect(sec.locator('[aria-busy="true"], .sk')).toHaveCount(0, { timeout: 30_000 });
  const avisos = await sec.locator('p.error').allInnerTexts();
  expect(avisos, `Estadísticas enseña un error: «${avisos.join(' | ')}». Errores: ${[...errors, ...consoleErrors].join(' | ')}`).toEqual([]);
}

test('las estadísticas de un repertorio se abren', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await openFirstRepertoire(page);
  await page.locator('.app button:visible', { hasText: 'Estadísticas' }).first().click();
  await page.locator('section.estx').getByRole('button', { name: 'Estudio', exact: true }).click();
  await expectStatsWork(page, 'section.estx', errors);
  expect(errors).toEqual([]);
});

test('partidas ya no está en el menú: las cuentas y "Subir PGN" están en Ajustes', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await expect(nav(page, 'Ajustes')).toBeVisible();
  await expect(page.locator('button:visible', { hasText: 'Partidas' })).toHaveCount(0);
  await nav(page, 'Ajustes').click();
  await page.locator('.settings-tabs').getByRole('button', { name: 'Partidas', exact: true }).click();
  await expect(page.locator('.settings .games')).toBeVisible();
  await expect(page.locator('.settings .games h3:text-is("Tus cuentas y nombres")')).toBeVisible();
  await expect(page.locator('.settings .games').getByText('Subir PGN')).toBeVisible();
  await expect(page.locator('.games-list')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('partidas: ya no hay botón de recalcular (las salidas del libro se calculan solas en el servidor)', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await nav(page, 'Ajustes').click();
  await page.locator('.settings-tabs').getByRole('button', { name: 'Partidas', exact: true }).click();
  await expect(page.locator('.settings .games')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Recalcular con mis repertorios' })).toHaveCount(0);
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

test('estadísticas carga (con o sin partidas): Estudio y Partidas', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await nav(page, 'Estadísticas').click();
  const consoleErrors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  await expect(page.locator('.global-stats h1')).toBeVisible();
  await expectStatsWork(page, '.global-stats', errors, consoleErrors);
  expect(errors).toEqual([]);
});

/**
 * En el móvil nada debe salirse por la derecha: si algo ensancha la página, lo que
 * va fijo (ventanas, tablero ampliado) se descoloca y hay que desplazarse de lado.
 * Si falla, dice qué elementos se salen.
 */
async function expectNoSideScroll(page: Page, where: string) {
  const out = await page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const wide = document.documentElement.scrollWidth;
    const culprits: string[] = [];
    if (wide > w + 1) {
      for (const el of Array.from(document.querySelectorAll('body *'))) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.right <= w + 1) continue;
        // El más profundo: si un hijo también se sale, el culpable es el hijo.
        if (Array.from(el.children).some((c) => c.getBoundingClientRect().right > w + 1)) continue;
        const name = (e: Element) => {
          const cls = typeof e.className === 'string' ? e.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
          return `${e.tagName.toLowerCase()}${cls ? '.' + cls : ''}`;
        };
        const text = (el.textContent ?? '').trim().slice(0, 30);
        const parents = [el.parentElement, el.parentElement?.parentElement].filter(Boolean).map((e) => name(e!)).join(' < ');
        culprits.push(`${name(el)} «${text}» en ${parents} (de ${Math.round(r.left)} a ${Math.round(r.right)}px)`);
        if (culprits.length >= 6) break;
      }
    }
    return { w, wide, culprits };
  });
  expect.soft(out.wide, `${where}: la página mide ${out.wide}px y la pantalla ${out.w}px. Se salen: ${out.culprits.join(', ')}`).toBeLessThanOrEqual(out.w + 1);
}

// 412 px (Pixel 7) y 360 px (los móviles Android más estrechos que se usan).
for (const width of [412, 360]) test(`en el móvil (${width} px), ajustes (con las partidas) y estadísticas caben sin desplazarse de lado`, async ({ page }, info) => {
  test.skip(info.project.name !== 'movil', 'solo en el móvil');
  await page.setViewportSize({ width, height: 800 });
  const errors = watchErrors(page);
  await page.goto('/');
  await nav(page, 'Ajustes').click();
  await page.locator('.settings-tabs').getByRole('button', { name: 'Partidas', exact: true }).click();
  await expect(page.locator('.settings .games')).toBeVisible();
  await expectNoSideScroll(page, 'Ajustes');

  await page.goto('/');
  await openFirstRepertoire(page);
  await page.locator('.app button:visible', { hasText: 'Estadísticas' }).first().click();
  await page.locator('section.estx').getByRole('button', { name: 'Estudio', exact: true }).click();
  await expect(page.locator('section.estx h2#h-erep, section.estx .empty').first()).toBeVisible({ timeout: 30_000 });
  await expectNoSideScroll(page, 'Estadísticas del repertorio, estudio');
  await page.locator('section.estx').getByRole('button', { name: 'Partidas', exact: true }).click();
  await expect(page.locator('section.estx h2#h-srep, section.estx h2#h-ep, section.estx .empty').first()).toBeVisible({ timeout: 30_000 });
  await expectNoSideScroll(page, 'Estadísticas del repertorio, partidas');

  await nav(page, 'Estadísticas').click();
  await expect(page.locator('.global-stats h2#h-erep, .global-stats .empty').first()).toBeVisible({ timeout: 30_000 });
  await expectNoSideScroll(page, 'Estadísticas generales');
  await page.locator('.global-stats').getByRole('button', { name: 'Partidas', exact: true }).click();
  await expect(page.locator('.global-stats h2#h-srep, .global-stats h2#h-ep, .global-stats .empty').first()).toBeVisible({ timeout: 30_000 });
  await expectNoSideScroll(page, 'Estadísticas generales, partidas');
  expect(errors).toEqual([]);
});

test('en el ordenador se ve la versión bajo el usuario', async ({ page }, info) => {
  test.skip(info.project.name !== 'ordenador', 'en el móvil no hay barra lateral');
  await page.goto('/');
  await expect(page.locator('.side-version')).toBeVisible();
});
