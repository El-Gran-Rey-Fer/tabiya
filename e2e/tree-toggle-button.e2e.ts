// Mobile floating button that switches between the board and the repertoire tree.
// Repertoire data is mocked in the browser.
import { test, expect, type Page, type Route } from '@playwright/test';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeUci } from 'chessops/util';
import { makeSan } from 'chessops/san';

type Row = { from_epd: string; uci: string; san: string; to_epd: string; ours: boolean; priority: number; important: boolean; no_study: boolean };

/** Línea principal larga con una alternativa en cada jugada: el árbol se anida muchos niveles. */
function wideTree() {
  const pos = Chess.default();
  const start = makeFen(pos.toSetup(), { epd: true });
  const rows: Row[] = [];
  const seen = new Set<string>([start]);
  const row = (p: Chess, move: { from: number; to: number }, priority: number): Row => {
    const from = makeFen(p.toSetup(), { epd: true });
    const ours = p.turn === 'white';
    const san = makeSan(p, move);
    const uci = makeUci(move);
    const q = p.clone();
    q.play(move);
    return { from_epd: from, uci, san, to_epd: makeFen(q.toSetup(), { epd: true }), ours, priority, important: false, no_study: false };
  };
  const legal = (p: Chess) => {
    const out: { from: number; to: number }[] = [];
    for (const [from, dests] of p.allDests()) for (const to of dests) out.push({ from, to });
    return out;
  };
  for (let i = 0; i < 30 && !pos.isEnd(); i++) {
    const moves = legal(pos);
    // La principal y una alternativa que lleve a una posición nueva.
    const fresh = moves.filter((m) => { const q = pos.clone(); q.play(m); return !seen.has(makeFen(q.toSetup(), { epd: true })); });
    if (fresh.length < 2) break;
    const main = fresh[(i * 7) % fresh.length];
    const alt = fresh[(i * 7 + 1) % fresh.length];
    rows.push(row(pos, main, 1));
    const altRow = row(pos, alt, 2);
    seen.add(altRow.to_epd);
    rows.push(altRow);
    pos.play(main);
    seen.add(makeFen(pos.toSetup(), { epd: true }));
  }
  return { start, rows };
}

async function reply(route: Route, body: unknown) {
  // Si la prueba ya terminó mientras se pedía la respuesta real, no hay nada que responder.
  const real = await route.fetch().catch(() => null);
  if (!real) return;
  const headers = { ...real.headers() };
  for (const h of ['content-length', 'content-encoding', 'content-range']) delete headers[h];
  await route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(body) });
}

async function mockData(page: Page) {
  const { start, rows } = wideTree();
  const only = (match: (u: URL) => boolean, body: unknown) => async (route: Route) => {
    if (route.request().method() !== 'GET' || !match(new URL(route.request().url()))) return route.fallback();
    await reply(route, body);
  };
  await page.route(/\/rest\/v1\/repertoires\?/, only((u) => (u.searchParams.get('select') ?? '').includes('root_epd'),
    { name: 'Prueba del botón', color: 'white', root_epd: start }));
  await page.route(/\/rest\/v1\/repertoire_moves\?/, only((u) => (u.searchParams.get('select') ?? '').startsWith('from_epd'), rows));
}

async function open(page: Page, w: number, h: number) {
  await page.setViewportSize({ width: w, height: h });
  await mockData(page);
  await page.goto('/');
  await page.locator('button:visible', { hasText: 'Repertorios' }).first().click();
  await page.locator('.rep-item').first().click();
  await expect(page.locator('aside .tree-move').first()).toBeVisible({ timeout: 30_000 });
  // Las bifurcaciones salen plegadas: se abren todas para que el árbol sea el completo.
  for (let n = await page.locator('.tree-toggle[aria-label="Desplegar"]').count(); n > 0; n = await page.locator('.tree-toggle[aria-label="Desplegar"]').count()) {
    await page.locator('.tree-toggle[aria-label="Desplegar"]').first().click();
  }
}

test('el botón salta del tablero al árbol y de vuelta', async ({ page }) => {
  await open(page, 390, 844);
  // dispatchEvent: la jugada puede quedar justo bajo el botón flotante o la barra inferior.
  await page.locator('aside .tree-move').last().dispatchEvent('click');
  await page.locator('aside .tree-move.current').scrollIntoViewIfNeeded();
  const fab = page.locator('.jump-fab');
  await expect(fab).toBeVisible();
  const boardTop = () => page.evaluate(() => (document.querySelector('.board-wrap') as HTMLElement).getBoundingClientRect().top + window.scrollY);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(await boardTop());
  // Con el tablero fuera de pantalla, el botón lleva al tablero.
  await fab.click();
  await expect.poll(async () => (await page.evaluate(() => window.scrollY)) < (await boardTop())).toBe(true);
  // Con el tablero a la vista, lleva a la jugada actual del árbol.
  await expect(fab).toHaveAttribute('aria-label', 'Ir a la jugada en el árbol');
  await fab.click();
  await expect.poll(() => page.evaluate(() => {
    const r = document.querySelector('aside .tree-move.current')!.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= window.innerHeight;
  })).toBe(true);
});

test('en pantalla ancha el botón no se ve', async ({ page }) => {
  await open(page, 1200, 800);
  await expect(page.locator('.jump-fab')).toBeHidden();
});
