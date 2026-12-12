// Estadísticas: la pantalla no salta al cargar. Las secciones existen desde el primer pintado, en un
// orden fijo, con un esqueleto hasta que llega su dato (cada petición tarda lo que tarda).
// Usa la cuenta de prueba de la base de datos de pruebas, como humo.e2e.ts.
import { test, expect, type Page } from '@playwright/test';

const nav = (page: Page, name: string) => page.locator('button:visible', { hasText: name }).first();

const TITLES = {
  comoTeVa: 'Cómo te va',
  mejoras: '¿Mejoras?',
  cuestan: 'Las que más te cuestan al repasar',
  tuEstudio: 'Tu estudio',
} as const;
type Title = keyof typeof TITLES;

test('Estadísticas: el contenido no se mueve al cargar', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/');
  await expect(page.locator('.library').first()).toBeVisible();
  // La app abre en Mis repertorios: se espera a que acabe de cargar su lista y el progreso, para que
  // sus propios movimientos no cuenten como desplazamiento de Estadísticas.
  await expect(page.locator('.rep-item, .welcome').first()).toBeVisible();
  await page.waitForLoadState('networkidle');

  // stats_summary (lo de arriba y lo que más pesa) tarda a propósito; el estudio, la evolución y
  // lo que no cubres llegan rápido. Antes, lo rápido salía arriba del todo y luego lo lento lo empujaba.
  let statsArrived = false;
  await page.route('**/rpc/stats_summary', async (route) => {
    await new Promise((r) => setTimeout(r, 2500));
    await route.continue();
    statsArrived = true;
  });

  // Desplazamiento acumulado del diseño (CLS), solo desde que se entra en Estadísticas.
  await page.evaluate(() => {
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value;
      }).observe({ type: 'layout-shift' });
    } catch { /* el navegador no da layout-shift: solo se comprueban las posiciones */ }
  });

  await nav(page, 'Estadísticas').click();
  const sec = page.locator('.global-stats');
  const h3 = (k: Title) => sec.locator(`h3:text-is("${TITLES[k]}")`);
  const y = async (k: Title) => (await h3(k).boundingBox())!.y + (await page.evaluate(() => window.scrollY));
  const ys = async () => ({ comoTeVa: await y('comoTeVa'), mejoras: await y('mejoras'), cuestan: await y('cuestan'), tuEstudio: await y('tuEstudio') });

  // 1. Primer pintado, con stats_summary sin llegar: las secciones ya están, con su título y en orden.
  for (const k of Object.keys(TITLES) as Title[]) await expect(h3(k)).toBeVisible();
  const first = await ys();
  expect(statsArrived, 'stats_summary no debería haber llegado todavía (la prueba la retrasa)').toBe(false);
  expect(first.comoTeVa).toBeLessThan(first.mejoras);
  expect(first.mejoras).toBeLessThan(first.cuestan);
  expect(first.cuestan).toBeLessThan(first.tuEstudio);
  // Mientras esperan, las secciones enseñan un esqueleto (no un texto de una línea que luego crece).
  await expect(sec.locator('.skeleton[aria-busy="true"]').first()).toBeVisible();

  // 2. Llega lo rápido (el estudio): lo que va por encima no se mueve.
  await expect(sec.locator('h3:text-is("Tu estudio") + dl.stats-cards')).toBeVisible({ timeout: 30_000 });
  const afterStudy = await ys();
  const stillWaiting = !statsArrived;
  if (stillWaiting) {
    // Con stats_summary aún sin llegar, lo que llegó después (estudio, evolución, lo que no cubres) no ha
    // movido "¿Mejoras?" respecto a "Cómo te va". Se mide la distancia entre los dos títulos y no la
    // posición absoluta: encima puede salir el aviso "preparando" de las partidas antiguas, que no es de esta prueba.
    expect(Math.abs((afterStudy.mejoras - afterStudy.comoTeVa) - (first.mejoras - first.comoTeVa))).toBeLessThanOrEqual(2);
  }

  // 3. Llega lo lento. Con partidas, el orden de las secciones es el mismo.
  await expect(sec.locator('.sin-partidas, .stats-resumen').first()).toBeVisible({ timeout: 30_000 });
  await expect(sec.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 30_000 });
  const conPartidas = (await sec.locator('.sin-partidas').count()) === 0;
  if (conPartidas) {
    const last = await ys();
    expect(last.comoTeVa).toBeLessThan(last.mejoras);
    expect(last.mejoras).toBeLessThan(last.cuestan);
    expect(last.cuestan).toBeLessThan(last.tuEstudio);
  } else {
    // La cuenta de prueba no tiene partidas: la pantalla enseña solo el aviso y el estudio, y no hay
    // "Cómo te va" ni evolución que comparar. Lo que se comprueba es que los títulos del estudio, que
    // estaban desde el principio, siguen ahí y en orden tras llegar la respuesta retrasada.
    // Lo que NO cubre este caso: el salto de lo de arriba (necesita partidas).
    await expect(h3('cuestan')).toBeVisible();
    await expect(h3('tuEstudio')).toBeVisible();
    expect(await y('cuestan')).toBeLessThan(await y('tuEstudio'));
  }

  // 4. Red de seguridad: el desplazamiento acumulado durante toda la carga es bajo (Chromium lo da).
  await page.waitForTimeout(500);
  const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
  expect(cls, `CLS durante la carga de Estadísticas: ${cls.toFixed(3)}`).toBeLessThan(0.1);
  expect(errors).toEqual([]);
});

test('Estadísticas: se abre arriba aunque vengas desplazado de otra pantalla', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.library').first()).toBeVisible();
  // Se simula una pantalla anterior larga y desplazada hacia abajo.
  await page.evaluate(() => {
    document.body.style.minHeight = '4000px';
    window.scrollTo(0, 1500);
  });
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
  await nav(page, 'Estadísticas').click();
  await expect(page.locator('.global-stats h3').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});
