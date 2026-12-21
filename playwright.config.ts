// Playwright end-to-end test settings: tests in e2e/, run against a Vercel preview or localhost.
import { defineConfig, devices } from '@playwright/test';

// Pruebas de humo contra una vista previa de Vercel (base de datos de pruebas,
// con la cuenta de prueba que entra sola). E2E_BASE_URL: la dirección de la vista previa.
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:5173';

// La casilla de partidas como repaso va encendida por defecto: en las pruebas de pantalla arranca apagada para
// que la cuenta de prueba no reprocese sus partidas mientras corren. Solo game-review-setting.e2e.ts parte de cero.
const SIN_REPASO_DE_PARTIDAS = {
  cookies: [],
  origins: [{ origin: new URL(baseURL).origin, localStorage: [{ name: 'tabiya-ajustes-estudio', value: JSON.stringify({ gamesCountAsReview: false }) }] }],
};

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  timeout: 45_000,
  expect: { timeout: 15_000 },
  retries: 1,
  workers: 1, // la misma cuenta de prueba: mejor de una en una
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL,
    storageState: SIN_REPASO_DE_PARTIDAS,
    trace: 'retain-on-failure',
    extraHTTPHeaders: process.env.VERCEL_BYPASS ? { 'x-vercel-protection-bypass': process.env.VERCEL_BYPASS } : undefined,
  },
  projects: [
    { name: 'ordenador', use: { ...devices['Desktop Chrome'] } },
    { name: 'movil', use: { ...devices['Pixel 7'] } },
  ],
});
