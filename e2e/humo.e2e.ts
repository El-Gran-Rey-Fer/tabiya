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
  await expect(page.locator('.library').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('Inicio ya no está en el menú y Mis repertorios trae "Repasar todo"', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await expect(page.locator('.library').first()).toBeVisible();
  await expect(page.locator('button:visible', { hasText: /^Hoy$/ })).toHaveCount(0);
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
 * Estadísticas: la del menú y la de un repertorio son la misma pantalla y el mismo cálculo.
 * Cargan (con partidas o sin ellas), la evolución responde a los botones de periodo y no sale ningún error.
 */
async function expectStatsWork(page: Page, root: string, errors: string[], consoleErrors: string[] = []) {
  const sec = page.locator(root);
  const ok = await sec.locator('.sin-partidas, .stats-resumen').first().waitFor({ timeout: 30_000 }).then(() => true, () => false);
  const shown = (await sec.innerText().catch(() => '')).slice(0, 400).replace(/\s+/g, ' ');
  expect(ok, `Estadísticas no termina de cargar. Se ve: «${shown}». Errores: ${[...errors, ...consoleErrors].join(' | ')}`).toBe(true);
  if (await sec.locator('.sin-partidas').count() === 0) {
    const botones = sec.locator('.games-filters button', { hasText: /trimestre|temporada|año/i });
    await expect(botones.first()).toBeVisible();
    await botones.last().click();
    const evo = await sec.locator('.pcharts, .sin-periodos, p.error').first().waitFor({ timeout: 30_000 }).then(() => true, () => false);
    expect(evo, `La evolución no carga. Se ve: «${(await sec.innerText().catch(() => '')).slice(0, 400).replace(/\s+/g, ' ')}»`).toBe(true);
  }
  // El título sale desde el primer pintado (con un esqueleto): se espera a que lleguen las tarjetas del estudio.
  await expect(sec.locator('h3:text-is("Tu estudio") + dl.stats-cards, p.error').first()).toBeVisible({ timeout: 30_000 });
  const avisos = await sec.locator('p.error').allInnerTexts();
  expect(avisos, `Estadísticas enseña un error: «${avisos.join(' | ')}». Errores: ${[...errors, ...consoleErrors].join(' | ')}`).toEqual([]);
}

test('las estadísticas de un repertorio se abren', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await openFirstRepertoire(page);
  await page.locator('.app button:visible', { hasText: 'Estadísticas' }).first().click();
  await expectStatsWork(page, 'section.stats', errors);
  expect(errors).toEqual([]);
});

test('lo que no cubres funciona con todos los repertorios, sin pedir elegir uno', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await nav(page, 'Estadísticas').click();
  const sec = page.locator('.global-stats');
  await expect(sec.locator('.sin-partidas, .stats-resumen').first()).toBeVisible({ timeout: 30_000 });
  await expect(sec.locator('h3:text-is("Tu estudio") + dl.stats-cards, p.error').first()).toBeVisible({ timeout: 30_000 });
  // Los títulos salen desde el principio con un esqueleto: se espera a que todo haya cargado antes de mirar las tablas.
  await expect(sec.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 30_000 });
  // Con "Todos los repertorios" ya no se pide elegir uno. La tabla sale si hay datos de Lichess.
  await expect(sec.getByText(/Elige un repertorio/)).toHaveCount(0);
  expect(await sec.locator('p.error').allInnerTexts()).toEqual([]);
  const tabla = sec.locator('h3:text-is("Lo que más te puede salir y no tienes")');
  if (await tabla.count()) await expect(tabla.locator('xpath=following-sibling::div[1]//tr').first()).toBeVisible();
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

test('partidas: ya no hay botón de recalcular (las salidas del libro se calculan solas en el servidor)', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await nav(page, 'Partidas').click();
  await expect(page.locator('.games h2')).toBeVisible();
  await expect(page.locator('.games-loading')).toHaveCount(0, { timeout: 30_000 });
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

test('estadísticas carga (con o sin partidas) y se pueden filtrar por repertorio', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await nav(page, 'Estadísticas').click();
  const consoleErrors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  await expect(page.locator('.global-stats h2')).toBeVisible();
  await expectStatsWork(page, '.global-stats', errors, consoleErrors);
  // El repertorio es un filtro más: con uno elegido salen los mismos bloques.
  const filtro = page.locator('.global-stats .games-filters select').first();
  if (await filtro.locator('option').count() > 1) {
    await filtro.selectOption({ index: 1 });
    await expectStatsWork(page, '.global-stats', errors, consoleErrors);
  }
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
for (const width of [412, 360]) test(`en el móvil (${width} px), partidas, visor y estadísticas caben sin desplazarse de lado`, async ({ page }, info) => {
  test.skip(info.project.name !== 'movil', 'solo en el móvil');
  await page.setViewportSize({ width, height: 800 });
  const errors = watchErrors(page);
  await page.goto('/');
  await nav(page, 'Partidas').click();
  await expect(page.locator('.games-loading')).toHaveCount(0, { timeout: 30_000 });
  await expectNoSideScroll(page, 'Partidas');
  const ver = page.getByRole('button', { name: 'Ver partida' }).first();
  if (await ver.count()) {
    await ver.click();
    await expect(page.locator('.game-viewer .cg-wrap')).toBeVisible({ timeout: 15_000 });
    await expectNoSideScroll(page, 'Visor de partida');
    await page.locator('.modal-close').click();
  } else info.annotations.push({ type: 'aviso', description: 'La cuenta de prueba no tiene partidas: no se ha probado el visor' });

  await page.goto('/');
  await openFirstRepertoire(page);
  await page.locator('.app button:visible', { hasText: 'Estadísticas' }).first().click();
  await expect(page.locator('section.stats .sin-partidas, section.stats h3:text-is("Cómo te va")').first()).toBeVisible({ timeout: 30_000 });
  await expectNoSideScroll(page, 'Estadísticas del repertorio');
  const mini = page.locator('.mini-board').first();
  if (await mini.count()) {
    await mini.click();
    await expect(page.locator('.mini-board-big')).toBeVisible();
    await expectNoSideScroll(page, 'Tablero ampliado');
    await page.locator('.mini-board-close').click();
    await expect(page.locator('.mini-board-overlay')).toHaveCount(0);
  } else info.annotations.push({ type: 'aviso', description: 'Sin tableros pequeños en las estadísticas: no se ha probado el ampliado' });

  await nav(page, 'Estadísticas').click();
  await expect(page.locator('.global-stats .sin-partidas, .global-stats h3:text-is("Cómo te va")').first()).toBeVisible({ timeout: 30_000 });
  await expectNoSideScroll(page, 'Estadísticas generales');
  expect(errors).toEqual([]);
});

test('en el ordenador se ve la versión bajo el usuario', async ({ page }, info) => {
  test.skip(info.project.name !== 'ordenador', 'en el móvil no hay barra lateral');
  await page.goto('/');
  await expect(page.locator('.side-version')).toBeVisible();
});
