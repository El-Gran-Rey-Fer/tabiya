// Branch names: set, change and remove them with the right-click menu on the tree. Without edit rights there is no option.
// Data is replaced in the browser (page.route), so nothing reaches the test account.
import { test, expect, type Page, type Route } from '@playwright/test';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeUci } from 'chessops/util';
import { parseSan, makeSan } from 'chessops/san';
import { englishNotation } from './english-notation';

/** Líneas de prueba (repertorio de blancas): 1. e4 e5 2. Nf3 Nc6 / 2...Nf6 y 1...c5. Bifurcan 1...e5 (frente a c5) y 2...Nc6 (frente a Nf6). */
function line() {
  const epds: string[] = [];
  const seen = new Set<string>();
  const rows: { from_epd: string; uci: string; san: string; to_epd: string; ours: boolean; priority: number; important: boolean; no_study: boolean }[] = [];
  for (const sans of [['e4', 'e5', 'Nf3', 'Nc6'], ['e4', 'e5', 'Nf3', 'Nf6'], ['e4', 'c5']]) {
    const pos = Chess.default();
    if (epds.length === 0) epds.push(makeFen(pos.toSetup(), { epd: true }));
    for (const san of sans) {
      const move = parseSan(pos, san)!;
      const from = makeFen(pos.toSetup(), { epd: true });
      const ours = pos.turn === 'white';
      const uci = makeUci(move);
      const canonical = makeSan(pos, move);
      pos.play(move);
      const to = makeFen(pos.toSetup(), { epd: true });
      if (seen.has(from + uci)) continue;
      seen.add(from + uci);
      epds.push(to);
      rows.push({ from_epd: from, uci, san: canonical, to_epd: to, ours, priority: 1, important: false, no_study: false });
    }
  }
  return { epds, rows };
}

/** Responde con `body` en lugar de lo que diga el servidor (conservando sus cabeceras, p. ej. las de CORS). */
async function reply(route: Route, body: unknown) {
  const real = await route.fetch().catch(() => null);
  if (!real) return;
  const headers = { ...real.headers() };
  for (const h of ['content-length', 'content-encoding', 'content-range']) delete headers[h];
  await route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(body) });
}

async function mockData(page: Page) {
  await englishNotation(page);
  const { epds, rows } = line();
  const [start] = epds;
  const only = (match: (u: URL) => boolean, body: unknown) => async (route: Route) => {
    if (route.request().method() !== 'GET' || !match(new URL(route.request().url()))) return route.fallback();
    await reply(route, body);
  };
  await page.route(/\/rest\/v1\/repertoires\?/, only((u) => (u.searchParams.get('select') ?? '').includes('root_epd'),
    { name: 'Prueba de nombres', color: 'white', root_epd: start }));
  await page.route(/\/rest\/v1\/repertoire_moves\?/, only((u) => (u.searchParams.get('select') ?? '').startsWith('from_epd'), rows));
  await page.route(/\/rest\/v1\/position_notes\?/, only(() => true, []));
  await page.route(/\/rest\/v1\/branch_names\?/, only(() => true, []));
  // Los ajustes no se suben a la cuenta de prueba.
  await page.route(/\/rest\/v1\/rpc\/set_user_setting/, (route) =>
    route.fulfill({
      status: route.request().method() === 'OPTIONS' ? 204 : 200,
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
      contentType: 'application/json',
      body: route.request().method() === 'OPTIONS' ? '' : 'null',
    }));
  // Sin tarjetas: la primera jugada es nueva (sale con su flecha). Y los repasos no se suben.
  await page.route(/\/rest\/v1\/move_cards\?/, only(() => true, []));
  await page.route(/\/rest\/v1\/rpc\/save_(move_)?review/, (route) =>
    route.fulfill({
      status: route.request().method() === 'OPTIONS' ? 204 : 200,
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
      contentType: 'application/json',
      body: route.request().method() === 'OPTIONS' ? '' : 'null',
    }));
}

/** Anota lo que se sube a branch_names (sin tocar la cuenta de prueba). */
async function captureWrites(page: Page) {
  const writes: { method: string; url: string; body: string }[] = [];
  await page.route(/\/rest\/v1\/branch_names/, async (route) => {
    const req = route.request();
    if (req.method() === 'GET') return route.fallback();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    writes.push({ method: req.method(), url: req.url(), body: req.postData() ?? '' });
    await route.fulfill({ status: 201, headers: cors, contentType: 'application/json', body: '' });
  });
  return writes;
}

/** Vuelve al árbol sin recargar la página (lo puesto en la sesión se conserva). */
async function volverArbol(page: Page) {
  await page.locator('button:visible', { hasText: 'Repertorios' }).first().click();
  await page.locator('.rep-item').first().click();
  await expect(page.locator('.tree')).toBeVisible();
}

/** Va a Ajustes desde la barra. */
async function irAjustes(page: Page) {
  await page.locator('button:visible', { hasText: 'Ajustes' }).first().click();
  await expect(page.getByRole('heading', { name: 'Ajustes' })).toBeVisible();
  await page.locator('.settings-tabs').getByRole('button', { name: 'Estudio', exact: true }).click();
}

async function openRepertoire(page: Page) {
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Repertorios' }).first().click();
  await page.locator('.rep-item').first().click();
  await expect(page.locator('.tree')).toBeVisible();
  // Las bifurcaciones salen plegadas: se abren todas para que el árbol sea el completo.
  for (let n = await page.locator('.tree-toggle[aria-label="Desplegar"]').count(); n > 0; n = await page.locator('.tree-toggle[aria-label="Desplegar"]').count()) {
    await page.locator('.tree-toggle[aria-label="Desplegar"]').first().click();
  }
}

const move = (page: Page, san: string) => page.locator('.tree button', { hasText: san }).first().click();
/** Abre el menú de la jugada: clic derecho en ordenador, pulsación larga en móvil. */
async function menu(page: Page, san: string) {
  const el = page.locator('.tree button', { hasText: san }).first();
  // Diagnóstico: si la jugada no aparece, se deja en el registro lo que hay en el árbol (no cambia lo que se comprueba).
  if (!(await el.waitFor({ state: 'attached', timeout: 15000 }).then(() => true, () => false))) {
    const arbol = await page.locator('.tree').innerText().catch(() => '(sin .tree)');
    const desplegar = await page.locator('.tree-toggle[aria-label="Desplegar"]').count();
    const botones = await page.locator('.tree button').allInnerTexts();
    console.log(`[diag] no aparece "${san}". Desplegar pendientes: ${desplegar}. Botones del árbol: ${botones.length}\n[diag] texto del árbol:\n${arbol}`);
  }
  if (test.info().project.name === 'movil') {
    await el.scrollIntoViewIfNeeded();
    const box = (await el.boundingBox())!;
    await el.dispatchEvent('pointerdown', { pointerType: 'touch', clientX: box.x + 5, clientY: box.y + 5, isPrimary: true });
    await page.waitForTimeout(800);
    await el.dispatchEvent('pointerup', { pointerType: 'touch', clientX: box.x + 5, clientY: box.y + 5, isPrimary: true });
    // El móvil lanza un clic al soltar; la jugada lo ignora porque ya se abrió el menú.
    await el.dispatchEvent('click');
  } else {
    await el.click({ button: 'right' });
  }
  await expect(page.locator('.move-menu')).toBeVisible();
}
const campo = (page: Page) => page.getByLabel('Nombre de la rama', { exact: true });
const guardar = (page: Page) => page.getByRole('button', { name: 'Guardar', exact: true }).click();
const poner = (page: Page) => page.getByRole('menuitem', { name: 'Poner nombre a la rama', exact: true });
const cambiar = (page: Page) => page.getByRole('menuitem', { name: 'Cambiar nombre de la rama', exact: true });

test('el nombre se pone, cambia y quita con el clic derecho del árbol', async ({ page }) => {
  await mockData(page);
  const writes = await captureWrites(page);
  await openRepertoire(page);
  const box = page.locator('.branch-name');
  const text = box.locator('.branch-name-text');

  // Desde una jugada profunda (2.Nf3) se nombra la rama que empieza en 1...e5.
  await menu(page, 'Nf3');
  await poner(page).click();
  await campo(page).fill('Abierta');
  await guardar(page);
  await expect(campo(page)).toHaveCount(0);
  expect(writes.filter((w) => w.method === 'POST')).toHaveLength(1);
  expect(writes[0].body).toContain('Abierta');

  // La caja bajo el tablero es de solo lectura y dice dónde empieza.
  await move(page, 'Nf3');
  await expect(text).toHaveText('Rama: Abierta');
  await expect(box).not.toContainText('Poner nombre');
  await expect(box.getByRole('button')).toHaveCount(0);
  await move(page, 'e5');
  await expect(text).toHaveText('Rama: Abierta');
  await expect(box).toContainText('La rama empieza en 1...e5');
  // La rama hermana (1...c5) no lo hereda.
  await move(page, 'c5');
  await expect(text).toHaveCount(0);

  // El nombre sale antes de la jugada donde empieza la rama.
  const etiqueta = page.locator('.tree button', { has: page.locator('.tree-branch-name', { hasText: 'Abierta' }) });
  await expect(etiqueta).toHaveCount(1);
  const html = await etiqueta.innerHTML();
  expect(html.indexOf('tree-branch-name')).toBeLessThan(html.indexOf('e5'));

  // Subrama con su propio nombre: la cadena muestra los dos.
  await menu(page, 'Nc6');
  await poner(page).click();
  await campo(page).fill('Escocesa');
  await guardar(page);
  await move(page, 'Nc6');
  await expect(text).toHaveText('Rama: Abierta > Escocesa');
  await move(page, 'Nf6');
  await expect(text).toHaveText('Rama: Abierta');

  // Cambiar y quitar.
  await menu(page, 'Nc6');
  await expect(poner(page)).toHaveCount(0);
  await cambiar(page).click();
  await expect(campo(page)).toHaveValue('Escocesa');
  await campo(page).fill('Italiana');
  await guardar(page);
  await move(page, 'Nc6');
  await expect(text).toHaveText('Rama: Abierta > Italiana');
  await menu(page, 'Nc6');
  await cambiar(page).click();
  await campo(page).fill('');
  await guardar(page);
  await move(page, 'Nc6');
  await expect(text).toHaveText('Rama: Abierta');
  expect(writes.some((w) => w.method === 'DELETE')).toBe(true);
});

/** Guarda en memoria los nombres que se suben a branch_names, para que sigan al volver al árbol (que recarga el repertorio). */
async function nombresEnMemoria(page: Page) {
  const guardados = new Map<string, string>();
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await page.route(/\/rest\/v1\/branch_names/, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    if (req.method() === 'GET') {
      const body = [...guardados].map(([epd, name]) => ({ epd, name }));
      return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    }
    if (req.method() === 'POST') {
      const fila = JSON.parse(req.postData() ?? '{}') as { epd: string; name: string };
      guardados.set(fila.epd, fila.name);
    }
    if (req.method() === 'DELETE') {
      const epd = new URL(req.url()).searchParams.get('epd') ?? '';
      guardados.delete(epd.replace(/^eq\./, ''));
    }
    return route.fulfill({ status: 201, headers: cors, contentType: 'application/json', body: '' });
  });
}

/** Despliega las bifurcaciones plegadas: al volver al árbol salen otra vez plegadas. */
async function desplegarTodo(page: Page) {
  for (let n = await page.locator('.tree-toggle[aria-label="Desplegar"]').count(); n > 0; n = await page.locator('.tree-toggle[aria-label="Desplegar"]').count()) {
    await page.locator('.tree-toggle[aria-label="Desplegar"]').first().click();
  }
}

test('la casilla oculta y muestra los nombres de rama', async ({ page }) => {
  await mockData(page);
  await nombresEnMemoria(page);
  await openRepertoire(page);
  await menu(page, 'e5');
  await poner(page).click();
  await campo(page).fill('Abierta');
  await guardar(page);
  const label = page.locator('.tree-branch-name', { hasText: 'Abierta' });
  await expect(label).toHaveCount(1);
  await irAjustes(page);
  const casilla = page.getByLabel('Nombres de rama', { exact: true });
  await expect(casilla).toBeChecked();
  await casilla.uncheck();
  await volverArbol(page);
  await desplegarTodo(page);
  await expect(label).toHaveCount(0);
  await irAjustes(page);
  await casilla.check();
  await volverArbol(page);
  await desplegarTodo(page);
  await expect(label).toHaveCount(1);
});

test('sin conexión no sale la opción de poner nombre', async ({ page }) => {
  await mockData(page);
  await openRepertoire(page);
  await menu(page, 'e5');
  await expect(poner(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.context().setOffline(true);
  await menu(page, 'e5');
  await expect(page.getByRole('menuitem', { name: 'Copiar línea' })).toBeVisible();
  await expect(poner(page)).toHaveCount(0);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
