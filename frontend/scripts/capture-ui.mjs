// Captura telas principais da UI em 1920x1080 e 1280x720, tema escuro e claro.
// Uso: node scripts/capture-ui.mjs <url-base> <diretorio-saida>
// Requer backend e Vite (dev ou preview) rodando.
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const baseUrl = process.argv[2] ?? 'http://127.0.0.1:5173';
const outDir = path.resolve(process.argv[3] ?? '../docs/ui/capturas/antes');

const viewports = [
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '1280x720', width: 1280, height: 720 },
];

const states = [
  { name: 'home', hash: '#/' },
  { name: 'nota', hash: '#/note/Projetos/Atlas.md' },
  { name: 'grafo', hash: '#/graph' },
  { name: 'configuracoes', hash: '#/settings' },
  { name: 'database', hash: '#/database/Projetos.vbase' },
];

await mkdir(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
for (const theme of ['dark', 'light', 'hackthebox']) {
  for (const viewport of viewports) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: 1,
    });
    await context.addInitScript((mode) => {
      window.localStorage.setItem('vaultbase:theme', mode);
    }, theme);
    const page = await context.newPage();
    for (const state of states) {
      await page.goto(`${baseUrl}/${state.hash}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
      const file = path.join(outDir, `${state.name}-${viewport.name}-${theme}.png`);
      await page.screenshot({ path: file, fullPage: false });
      console.log(`capturado ${file}`);
    }
    await context.close();
  }
}
await browser.close();
