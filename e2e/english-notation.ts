// The test account is shared with the previews, where anyone can change the notation. Tests that look for
// moves by their letters ("Nf3") read the account settings with the notation forced to English.
import type { Page } from '@playwright/test';

export async function englishNotation(page: Page) {
  await page.route(/\/rest\/v1\/user_settings\?/, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const real = await route.fetch().catch(() => null);
    if (!real) return;
    const body = await real.json().catch(() => null) as { data?: object } | { data?: object }[] | null;
    const row = (Array.isArray(body) ? body[0] : body) ?? {};
    const next = { ...row, data: { ...row.data, 'tabiya-notacion': 'en' } };
    const headers = { ...real.headers() };
    for (const h of ['content-length', 'content-encoding', 'content-range']) delete headers[h];
    await route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(Array.isArray(body) ? [next] : next) });
  });
}
