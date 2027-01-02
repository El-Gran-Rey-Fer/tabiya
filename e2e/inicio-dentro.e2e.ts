// Inicio con sesión: primeros pasos de una cuenta nueva (añadir, practicar, cerrar la lista) y móvil a 390.
// Todos los datos se sustituyen en el navegador (page.route): no se toca la cuenta de prueba.
import { test, expect, type Page, type Route } from '@playwright/test';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range' };

/** Una cuenta inventada: lo que se añade o se guarda se recuerda mientras dura la prueba. */
async function mockAccount(page: Page, veteran = false, mistakes: Record<string, unknown>[] = [], session: Record<string, unknown> = { done: 0, items: [] }) {
  const db = {
    reps: veteran ? [{ id: 'rep-1', name: 'Italiana', color: 'black' }] : [] as { id: string; name: string; color: string }[],
    moves: [] as Record<string, unknown>[],
    settings: {} as Record<string, string>,
    studied: veteran,
    accounts: veteran ? [{ kind: 'lichess', value: 'alguien', synced_at: null }] : [],
  };
  const pgn = '[Event "Curso"]\n[Orientation "black"]\n\n1. e4 e5 2. Bc4 Nc6 3. Nf3 Bc5 *\n';
  await page.route(/\/rest\/v1\//, async (route: Route) => {
    const req = route.request();
    const method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    const url = new URL(req.url());
    const path = url.pathname.split('/rest/v1/')[1];
    const single = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object');
    const send = (body: unknown) => route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(single && Array.isArray(body) ? body[0] ?? null : body) });
    const id = url.searchParams.get('id')?.replace('eq.', '');
    if (path === 'repertoires') {
      if (method === 'POST') {
        const row = { id: `rep-${db.reps.length + 1}`, ...(req.postDataJSON() as { name: string; color: string; root_epd: string }) };
        db.reps.push(row);
        return send([row]);
      }
      return send(db.reps.filter((r) => !id || r.id === id).map((r) => ({ root_epd: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -', ...r, updated_at: '2027-01-01T00:00:00Z', repertoire_moves: [{ count: 3 }] })));
    }
    if (path === 'repertoire_moves') {
      if (method === 'POST') { db.moves.push(...(req.postDataJSON() as Record<string, unknown>[])); return send([]); }
      return send(db.moves.filter((m) => `eq.${m.repertoire_id}` === url.searchParams.get('repertoire_id')));
    }
    if (path === 'catalog_courses') return send([{ pgn }]);
    if (path === 'rep_activity') return send(db.studied ? db.reps.map((r) => ({ repertoire_id: r.id, studied_at: '2027-01-01T00:00:00Z' })) : []);
    if (path === 'rpc/rep_progress') return send(db.reps.map((r) => ({ repertoire_id: r.id, due: 0, learned: 0, learning: 0 })));
    if (path === 'player_accounts') return send(db.accounts);
    if (path === 'rpc/games_page') return send({ total: 0, sum: {}, rows: [] });
    if (path === 'rpc/recent_mistakes_v2') return send(mistakes);
    if (path === 'rpc/today_session') return send(session);
    if (path === 'rpc/exits_stale') return send(false);
    if (path === 'user_settings') return send([{ data: db.settings }]);
    if (path === 'rpc/set_user_setting') {
      const b = req.postDataJSON() as { p_key: string; p_value: string };
      db.settings[b.p_key] = b.p_value;
      return send(null);
    }
    return send([]);
  });
  return db;
}

const nav = (page: Page, name: string) => page.locator('button:visible', { hasText: name }).first();
const progreso = (page: Page) => page.locator('.ini-prog');

test('cuenta nueva: añadir, practicar y cerrar la lista', async ({ page }) => {
  const db = await mockAccount(page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('heading', { name: 'Termina de configurar tu cuenta' })).toBeVisible();
  await expect(progreso(page)).toContainText('0 de 4');
  await expect(page.locator('.cat article')).toHaveCount(3);

  await page.getByRole('button', { name: 'Añadir Cómo enfrentar la Apertura Italiana' }).click();
  await expect(page).toHaveURL(/\/repertoires\/rep-1$/);
  await expect(page.locator('.tree')).toBeVisible();

  await nav(page, 'Inicio').click();
  await expect(progreso(page)).toContainText('1 de 4');
  await expect(page.locator('.hero')).toBeVisible();

  await page.locator('[data-paso="practicar"]').getByRole('button', { name: 'Practicar' }).click();
  await expect(page).toHaveURL(/\/practice\/new$/);
  db.studied = true;
  await page.locator('.study-exit').first().click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(progreso(page)).toContainText('2 de 4');

  await page.getByRole('button', { name: 'Cerrar lista' }).click();
  await expect(page.locator('.pasos-inicio')).toHaveCount(0);
  await expect.poll(() => db.settings['tabiya-inicio'] ?? '').toContain('"cerrada":true');
  await page.reload();
  await expect(page.locator('.hero')).toBeVisible();
  await expect(page.locator('.pasos-inicio')).toHaveCount(0);
});

test('quien ya tiene repertorio, ha practicado y conectó Lichess no ve la lista', async ({ page }) => {
  const db = await mockAccount(page, true);
  await page.goto('/home');
  await expect(page.locator('.hero')).toBeVisible();
  await expect.poll(() => db.settings['tabiya-inicio'] ?? '').toContain('"cerrada":true');
  await expect(page.locator('.pasos-inicio')).toHaveCount(0);
});

test('cuenta nueva en un móvil de 390: sin desplazamiento lateral', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockAccount(page);
  await page.goto('/home');
  await expect(page.locator('.cat article')).toHaveCount(3);
  await expect(page.locator('.cat cg-board').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
});

const ITALIANA = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq -';
const error = (epd: string, times: number, repeated: boolean) =>
  ({ epd, color: 'white', played: 'd3', ply: 7, times, last_at: '2027-01-01T00:00:00Z', repertoire_id: 'rep-1', repeated, hit_at: null as string | null });

test('errores repetidos: tarjetas sin la jugada buena, caben en 390 y Practicar abre el estudio', async ({ page }) => {
  const db = await mockAccount(page, true, [error(ITALIANA, 4, true)]);
  db.moves.push({ repertoire_id: 'rep-1', from_epd: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -', uci: 'e2e4', san: 'e4', to_epd: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -', ours: true, priority: 1, important: false, no_study: false });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/home');
  await expect(page.getByRole('heading', { name: 'Tus errores más repetidos' })).toBeVisible();
  await expect(page.locator('.mistake')).toContainText('4 veces');
  await expect(page.locator('.mistake')).toContainText(/Última vez: 1 de enero/);
  await expect(page.locator('.mistake')).toContainText('Jugaste 4.d3');
  await expect(page.locator('.mistake')).not.toContainText('Cg5');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  await page.locator('.mistake').getByRole('button', { name: 'Practicar' }).click();
  await expect(page).toHaveURL(/\/repertoires\/rep-1\/study$/);
  await page.locator('.study-exit').first().click();
  await expect(page).toHaveURL(/\/home$/);
});

test('un error acertado hoy se queda en gris con tick; el de otro día ya no sale', async ({ page }) => {
  await mockAccount(page, true, [{ ...error(ITALIANA, 4, true), hit_at: new Date().toISOString() }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/home');
  await expect(page.locator('.mistake.done')).toHaveCount(1);
  await expect(page.getByRole('img', { name: 'Acertado hoy' })).toBeVisible();
  await page.unrouteAll();
  await mockAccount(page, true, [{ ...error(ITALIANA, 4, true), hit_at: new Date(Date.now() - 2 * 864e5).toISOString() }]);
  await page.evaluate(() => indexedDB.deleteDatabase('tabiya'));
  await page.reload();
  await expect(page.locator('.hero')).toBeVisible();
  await expect(page.locator('.mistake')).toHaveCount(0);
});

test('sin errores repetidos se titulan como los últimos; sin errores no hay bloque', async ({ page }) => {
  await mockAccount(page, true, [error(ITALIANA, 1, false)]);
  await page.goto('/home');
  await expect(page.getByRole('heading', { name: 'Tus últimos errores' })).toBeVisible();
  await page.unrouteAll();
  await mockAccount(page, true);
  await page.evaluate(() => indexedDB.deleteDatabase('tabiya'));
  await page.reload();
  await expect(page.locator('.hero')).toBeVisible();
  await expect(page.locator('.mistake')).toHaveCount(0);
});

test('las jugadas de las tarjetas siguen la notación de Ajustes, también con figuras', async ({ page }) => {
  const db = await mockAccount(page, true, [{ ...error(ITALIANA, 2, true), played: 'Nc3' }]);
  db.settings['tabiya-notacion'] = 'fig';
  await page.goto('/home');
  await expect(page.locator('.mistake')).toContainText('Jugaste 4.♘c3');
});

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
const item = (epd: string, kind: string) => ({ epd, kind, reps: ['rep-1'] });

test('sesión de hoy: menos de 20, tus errores debajo y el avance de la sesión', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const db = await mockAccount(page, true, [error(ITALIANA, 4, true)], { done: 0, items: [item(START, 'fail'), item('x', 'frequent'), item('y', 'pending'), item('z', 'pending')] });
  db.reps[0].color = 'white';
  db.moves.push({ repertoire_id: 'rep-1', from_epd: START, uci: 'e2e4', san: 'e4', to_epd: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -', ours: true, priority: 1, important: false, no_study: false });
  await page.goto('/home');
  await expect(page.locator('.hero-num')).toHaveText('4');
  await expect(page.locator('.hero-sub')).toHaveText('1 que fallas · 1 frecuente · 2 pendientes');
  await expect(page.getByRole('heading', { name: 'Tus errores más repetidos' })).toBeVisible();
  await expect(page.locator('.mistake')).toContainText('4 veces');
  await expect(page.locator('.ficha')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page).toHaveURL(/\/practice\/due$/);
  await expect(page.locator('.study-top')).toContainText('0 de 4');
});

test('sesión de hoy: sin partidas, con 20 hechas dice "Hecho por hoy" y ofrece otras', async ({ page }) => {
  await mockAccount(page, true, [], { done: 20, items: Array.from({ length: 20 }, (_, i) => item(`p${i}`, 'pending')) });
  await page.goto('/home');
  await expect(page.locator('.hero')).toContainText('Hecho por hoy');
  await expect(page.getByRole('button', { name: 'Otras 20' })).toBeEnabled();
  await expect(page.locator('.mistake')).toHaveCount(0);
  // Sin fallos, Inicio no se queda vacío: tus repertorios.
  await expect(page.getByRole('heading', { name: 'Tus repertorios' })).toBeVisible();
  await expect(page.locator('.ficha')).toContainText('Italiana');
});

test('sesión de hoy: al responder avanza y al acabar ofrece volver', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const session = { done: 0, items: [item(START, 'pending')] };
  const db = await mockAccount(page, true, [], session);
  db.reps[0].color = 'white';
  db.moves.push({ repertoire_id: 'rep-1', from_epd: START, uci: 'e2e4', san: 'e4', to_epd: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -', ours: true, priority: 1, important: false, no_study: false });
  await page.goto('/home');
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.locator('.study-top')).toContainText('0 de 1');
  const board = page.locator('cg-board').first();
  await expect(board).toBeVisible();
  const { width } = (await board.boundingBox())!;
  const square = (file: number, rank: number) => ({ position: { x: ((file + 0.5) * width) / 8, y: ((8 - rank + 0.5) * width) / 8 } });
  session.items = [];
  await expect(async () => {
    await board.click(square(4, 2));
    await board.click(square(4, 4));
    await expect(page.getByRole('heading', { name: 'Hecho por hoy' })).toBeVisible({ timeout: 3000 });
  }).toPass();
  await page.getByRole('button', { name: 'Volver a Inicio' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.locator('.hero')).toContainText('Lo tienes todo al día');
});

test('sin errores y nada por repasar salen tus repertorios y se abren', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockAccount(page, true, [], { done: 0, items: [] });
  await page.goto('/home');
  await expect(page.locator('.hero')).toContainText('Lo tienes todo al día');
  await expect(page.locator('.ficha cg-board')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  await page.locator('.ficha').click();
  await expect(page).toHaveURL(/\/(practice\/new|repertoires\/rep-1)$/);
});
