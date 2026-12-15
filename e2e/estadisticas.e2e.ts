// Estadísticas: la pantalla no salta al cargar. Las secciones existen desde el primer pintado, en un
// orden fijo, con un esqueleto hasta que llega su dato (cada petición tarda lo que tarda).
// Usa la cuenta de prueba de la base de datos de pruebas, como humo.e2e.ts.
import { test, expect, type Page } from '@playwright/test';

const nav = (page: Page, name: string) => page.locator('button:visible', { hasText: name }).first();

const TITLES = {
  comoTeVa: 'Cómo salen tus partidas del libro',
  mejoras: 'Tu evolución',
  importante: 'Lo importante',
  todas: 'Todas las salidas',
  porApertura: 'Por apertura',
} as const;
const ESTUDIO = { progreso: 'Tu progreso', repasos: 'Repasos por semana', fallas: 'Lo que más fallas' } as const;
type Title = keyof typeof TITLES;

test('Estadísticas: el contenido no se mueve al cargar y cada pestaña carga lo suyo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/');
  await expect(page.locator('.library').first()).toBeVisible();
  // La app abre en Mis repertorios: se espera a que acabe de cargar su lista y el progreso, para que
  // sus propios movimientos no cuenten como desplazamiento de Estadísticas.
  await expect(page.locator('.rep-item, .welcome').first()).toBeVisible();
  await page.waitForLoadState('networkidle');

  // stats_summary (lo de arriba y lo que más pesa) tarda a propósito: antes, lo rápido salía arriba
  // del todo y luego lo lento lo empujaba. Se anota qué peticiones salen para comprobar que cada pestaña pide lo suyo.
  let statsArrived = false;
  const rpcs: string[] = [];
  page.on('request', (r) => { const m = /\/rpc\/([a-z_]+)/.exec(r.url()); if (m) rpcs.push(m[1]); });
  await page.route('**/rpc/stats_summary', async (route) => {
    await new Promise((r) => setTimeout(r, 2500));
    await route.continue();
    statsArrived = true;
  });

  // Desplazamiento acumulado del diseño (CLS), solo desde que se entra en Estadísticas.
  await page.evaluate(() => {
    const w = window as unknown as { __cls: number; __clsWho: string[] };
    w.__cls = 0;
    w.__clsWho = [];
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean; sources?: { node?: Element }[] }[]) {
          if (e.hadRecentInput) continue;
          w.__cls += e.value;
          w.__clsWho.push(`${e.value.toFixed(3)} ${(e.sources ?? []).map((x) => `${x.node?.tagName}.${x.node?.className}`).join(',')}`);
        }
      }).observe({ type: 'layout-shift' });
    } catch { /* el navegador no da layout-shift: solo se comprueban las posiciones */ }
  });

  await nav(page, 'Estadísticas').click();
  const sec = page.locator('.global-stats');
  // Partidas es la pestaña por defecto
  await expect(sec.getByRole('tab', { name: 'Partidas' })).toHaveAttribute('aria-selected', 'true');
  const h3 = (text: string) => sec.locator(`h3:text-is("${text}")`);
  const y = async (text: string) => (await h3(text).boundingBox())!.y + (await page.evaluate(() => window.scrollY));

  // 1. Primer pintado, con stats_summary sin llegar: las secciones ya están, con su título y en orden.
  for (const k of Object.keys(TITLES) as Title[]) {
    if (k === 'todas') await expect(sec.locator('.todas-btn')).toBeVisible();
    else await expect(h3(TITLES[k])).toBeVisible();
  }
  const first = { comoTeVa: await y(TITLES.comoTeVa), mejoras: await y(TITLES.mejoras), importante: await y(TITLES.importante), porApertura: await y(TITLES.porApertura) };
  expect(statsArrived, 'stats_summary no debería haber llegado todavía (la prueba la retrasa)').toBe(false);
  expect(first.comoTeVa).toBeLessThan(first.mejoras);
  expect(first.mejoras).toBeLessThan(first.importante);
  expect(first.importante).toBeLessThan(first.porApertura);
  // Mientras esperan, las secciones enseñan un esqueleto (no un texto de una línea que luego crece).
  await expect(sec.locator('.skeleton[aria-busy="true"]').first()).toBeVisible();
  // Estudio no ha pedido nada todavía
  expect(rpcs).not.toContain('study_summary');
  expect(rpcs).not.toContain('study_streak');

  // 2. Llega lo lento. Con partidas, el orden de las secciones es el mismo.
  await expect(sec.locator('.sin-partidas, .salidas-split').first()).toBeVisible({ timeout: 30_000 });
  await expect(sec.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 30_000 });
  const conPartidas = (await sec.locator('.sin-partidas').count()) === 0;
  if (conPartidas) {
    const last = { comoTeVa: await y(TITLES.comoTeVa), mejoras: await y(TITLES.mejoras), importante: await y(TITLES.importante), porApertura: await y(TITLES.porApertura) };
    expect(last.comoTeVa).toBeLessThan(last.mejoras);
    expect(last.mejoras).toBeLessThan(last.importante);
    expect(last.importante).toBeLessThan(last.porApertura);
    // Red de seguridad de la carga de Partidas: el desplazamiento acumulado es bajo (Chromium lo da).
    await page.waitForTimeout(500);
    const cls = await page.evaluate(() => { const w = window as unknown as { __cls: number; __clsWho: string[] }; return { __cls: w.__cls, __clsWho: w.__clsWho }; });
    expect(cls.__cls, `CLS durante la carga de Partidas: ${cls.__cls.toFixed(3)} (${cls.__clsWho.join(' | ')})`).toBeLessThan(0.1);
    // "Todas las salidas" está plegado: sus tablas no están hasta abrirlo
    await expect(sec.locator('.stats-todas')).toHaveCount(0);
    await sec.locator('.todas-btn').click();
    await expect(sec.locator('.stats-todas')).toBeVisible();
  } else {
    // La cuenta de prueba no tiene partidas: la pantalla enseña solo el aviso. Lo que NO cubre este caso:
    // el orden y el salto de las secciones de Partidas (necesita partidas).
    await expect(sec.locator('.sin-partidas')).toBeVisible();
  }

  // 3. Estudio (se vuelve a contar desde cero): sus títulos salen desde el primer pintado, en orden, y su dato llega después sin esqueletos girando.
  await page.evaluate(() => { (window as unknown as { __cls: number }).__cls = 0; });
  // Cada petición de Estudio llega en un momento distinto (la racha antes que el resumen): el orden de
  // llegada no debe mover nada. Antes, el bloque de la racha reservaba el alto de otro y los títulos saltaban.
  await page.route('**/rpc/study_streak', async (route) => { await new Promise((r) => setTimeout(r, 1000)); await route.continue(); });
  await page.route('**/rpc/study_summary', async (route) => { await new Promise((r) => setTimeout(r, 2500)); await route.continue(); });
  await sec.getByRole('tab', { name: 'Estudio' }).click();
  await expect(sec.getByRole('tab', { name: 'Estudio' })).toHaveAttribute('aria-selected', 'true');
  for (const text of Object.values(ESTUDIO)) await expect(h3(text)).toBeVisible();
  const estudio1 = { repasos: await y(ESTUDIO.repasos), fallas: await y(ESTUDIO.fallas) };
  await expect(sec.locator('.stats-progreso, p.error').first()).toBeVisible({ timeout: 30_000 });
  await expect(sec.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 30_000 });
  // Los títulos están donde estaban en el primer pintado (unos píxeles de margen por el texto de las tarjetas).
  expect(Math.abs((await y(ESTUDIO.repasos)) - estudio1.repasos)).toBeLessThan(6);
  expect(Math.abs((await y(ESTUDIO.fallas)) - estudio1.fallas)).toBeLessThan(6);
  expect(await y(ESTUDIO.progreso)).toBeLessThan(await y(ESTUDIO.repasos));
  expect(await y(ESTUDIO.repasos)).toBeLessThan(await y(ESTUDIO.fallas));
  expect(rpcs).toContain('study_summary');
  expect(rpcs).toContain('study_streak');
  await expect(sec.locator('.stats-racha dt', { hasText: 'Racha actual' })).toBeVisible();
  if (await sec.locator('.stats-progreso').count()) {
    await expect(sec.locator('.resumen-leyenda li', { hasText: 'Sin ver' })).toBeVisible();
    await expect(sec.locator('.resumen-leyenda li', { hasText: 'Total de posiciones' })).toBeVisible();
  }

  // 4. Lo mismo con la carga de Estudio.
  await page.waitForTimeout(500);
  const clsE = await page.evaluate(() => { const w = window as unknown as { __cls: number; __clsWho: string[] }; return { __cls: w.__cls, __clsWho: w.__clsWho }; });
  expect(clsE.__cls, `CLS durante la carga de Estudio: ${clsE.__cls.toFixed(3)} (${clsE.__clsWho.join(' | ')})`).toBeLessThan(0.1);
  expect(errors).toEqual([]);
});

test('Estadísticas: las pestañas se manejan con el teclado y Filtros se despliega', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.library').first()).toBeVisible();
  await nav(page, 'Estadísticas').click();
  const sec = page.locator('.global-stats');
  const partidas = sec.getByRole('tab', { name: 'Partidas' });
  const estudio = sec.getByRole('tab', { name: 'Estudio' });
  await expect(partidas).toHaveAttribute('aria-selected', 'true');
  await partidas.focus();
  await page.keyboard.press('ArrowRight');
  await expect(estudio).toHaveAttribute('aria-selected', 'true');
  await expect(estudio).toBeFocused();
  await expect(sec.getByRole('tabpanel')).toBeVisible();
  // En Estudio solo hay filtro de repertorio
  const filtros = sec.locator('.stats-filtros-btn');
  await expect(filtros).toHaveText(/Filtros · Todo/);
  await expect(sec.locator('.stats-filtros')).toHaveCount(0);
  await filtros.click();
  await expect(sec.locator('.stats-filtros select')).toHaveCount(1);
  await partidas.click();
  await expect(sec.locator('.stats-filtros select')).toHaveCount(5);
  await filtros.click();
  await expect(sec.locator('.stats-filtros')).toHaveCount(0);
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
