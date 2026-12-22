// Política de privacidad y aviso legal: se ven sin iniciar sesión, tienen su dirección y se enlazan desde la entrada y Ajustes.
import { test, expect } from '@playwright/test';

// Clave de src/lib/useSession.ts: evita la entrada automática con la cuenta de prueba en esta pestaña.
const NO_AUTO = 'tabiya-sin-entrada-automatica';

test('sin sesión, la política de privacidad y el aviso legal se abren en su dirección', async ({ page }) => {
  await page.addInitScript((key) => sessionStorage.setItem(key, '1'), NO_AUTO);
  await page.goto('/privacidad');
  await expect(page).toHaveURL(/\/privacidad$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Política de privacidad' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entrar con Google' })).toHaveCount(0);

  await page.goto('/aviso-legal');
  await expect(page).toHaveURL(/\/aviso-legal$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Aviso legal' })).toBeVisible();
});

test('la pantalla de entrada enlaza a las páginas legales', async ({ page }) => {
  await page.addInitScript((key) => sessionStorage.setItem(key, '1'), NO_AUTO);
  await page.goto('/repertoires');
  const enlace = page.getByRole('link', { name: 'Aviso legal' });
  await expect(enlace).toBeVisible();
  await enlace.click();
  await expect(page).toHaveURL(/\/aviso-legal$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Aviso legal' })).toBeVisible();
});

test('desde Ajustes se llega a la privacidad y se vuelve a la app', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Ajustes' })).toBeVisible();
  await page.getByRole('link', { name: 'Privacidad' }).first().click();
  await expect(page).toHaveURL(/\/privacidad$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Política de privacidad' })).toBeVisible();
  await page.getByRole('link', { name: 'Volver a Tabiya' }).click();
  await expect(page).toHaveURL(/\/repertoires$/);
  await expect(page.locator('.library').first()).toBeVisible();
});
