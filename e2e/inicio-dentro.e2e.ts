// Inicio con sesión: primeros pasos de una cuenta nueva (añadir, practicar, cerrar la lista) y móvil a 390.
// Todos los datos se sustituyen en el navegador (page.route): no se toca la cuenta de prueba.
import { test, expect, type Page, type Route } from '@playwright/test';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range' };

/** Una cuenta inventada: lo que se añade o se guarda se recuerda mientras dura la prueba. */
async function mockAccount(page: Page, veteran = false) {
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
