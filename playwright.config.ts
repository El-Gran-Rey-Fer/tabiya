import { defineConfig, devices } from '@playwright/test';

// Pruebas de humo contra una vista previa de Vercel (base de datos de pruebas,
// con la cuenta de prueba que entra sola). E2E_BASE_URL: la dirección de la vista previa.
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  timeout: 45_000,
  expect: { timeout: 15_000 },
  retries: 1,
  workers: 1, // la misma cuenta de prueba: mejor de una en una
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
    extraHTTPHeaders: process.env.VERCEL_BYPASS ? { 'x-vercel-protection-bypass': process.env.VERCEL_BYPASS } : undefined,
  },
  projects: [
    { name: 'ordenador', use: { ...devices['Desktop Chrome'] } },
    { name: 'movil', use: { ...devices['Pixel 7'] } },
  ],
});
