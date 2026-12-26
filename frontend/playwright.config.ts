import { defineConfig } from '@playwright/test';

// E2E roda contra a stack já levantada (backend + Vite dev/preview), usando
// uma vault temporária. Nada aqui escreve na vault real do usuário.
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
