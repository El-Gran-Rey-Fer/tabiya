// Sin conexión con la sesión caducada: la cuenta y todos los repertorios siguen ahí, sin esperas.
import { test, expect, type Page } from '@playwright/test';

const SUPABASE = /\/(auth|rest)\/v1\//;

/** Cuántos repertorios se han guardado solos en el dispositivo. */
const guardados = (page: Page) => page.evaluate(() => new Promise<number>((resolve) => {
  const open = indexedDB.open('tabiya');
  open.onsuccess = () => {
    const all = open.result.transaction('kv').objectStore('kv').getAllKeys();
    all.onsuccess = () => resolve(all.result.filter((k) => String(k).includes(':rep:')).length);
  };
}));

/** El token de acceso, caducado hace dos horas (como al abrir la app al día siguiente). */
const caducar = (page: Page) => page.evaluate(() => {
  const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k))!;
  const s = JSON.parse(localStorage.getItem(key)!);
  localStorage.setItem(key, JSON.stringify({ ...s, expires_at: Math.floor(Date.now() / 1000) - 7200 }));
});

for (const caso of ['modo avión', 'wifi sin internet', 'wifi que no responde'] as const) {
  test(`${caso}: se entra al momento y se abre un repertorio que no se había abierto`, async ({ page }) => {
    await page.goto('/repertoires');
    await expect(page.locator('.rep-item').first()).toBeVisible();
    const total = await page.locator('.rep-item').count();
    await expect.poll(() => guardados(page), { timeout: 30_000 }).toBeGreaterThanOrEqual(total);

    await caducar(page);
    if (caso === 'modo avión') await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false }));
    await page.route(SUPABASE, (route) => (caso === 'wifi que no responde' ? undefined : route.abort('internetdisconnected')));
    await page.reload();

    await expect(page.locator('.rep-item').first()).toBeVisible({ timeout: 5_000 });
    await page.locator('.rep-item').first().click();
    await expect(page.locator('.cg-wrap').first()).toBeVisible({ timeout: 5_000 });
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });
}
