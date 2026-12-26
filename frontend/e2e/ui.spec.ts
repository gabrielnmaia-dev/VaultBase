import { expect, test } from '@playwright/test';

const ROUTES = [
  { name: 'home', hash: '#/' },
  { name: 'nota', hash: '#/note/Projetos/Atlas.md' },
  { name: 'grafo', hash: '#/graph' },
  { name: 'configuracoes', hash: '#/settings/appearance' },
  { name: 'database', hash: '#/database/Projetos.vbase' },
];

test.describe('visual lint e shell', () => {
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 1920, height: 1080 },
  ]) {
    test(`sem overflow, botões nomeados e árvore 28px em ${viewport.width}px`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      for (const route of ROUTES) {
        await page.goto(`/${route.hash}`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(150);

        // Nunca exibe o texto antigo duplicado.
        await expect(page.getByText('Nenhuma aba aberta')).toHaveCount(0);

        const metrics = await page.evaluate(() => {
          const doc = document.documentElement;
          const unnamedButtons = Array.from(
            document.querySelectorAll<HTMLElement>('button'),
          )
            .filter((el) => {
              const rect = el.getBoundingClientRect();
              const visible =
                rect.width > 0 &&
                rect.height > 0 &&
                getComputedStyle(el).visibility !== 'hidden';
              if (!visible) return false;
              const name =
                el.getAttribute('aria-label') ||
                el.getAttribute('title') ||
                el.textContent?.trim() ||
                '';
              return name.length === 0;
            })
            .map((el) => el.outerHTML.slice(0, 120));
          const treeRows = Array.from(
            document.querySelectorAll<HTMLElement>('[data-tree-row]'),
          )
            .filter((el) => el.getBoundingClientRect().height > 0)
            .map((el) => el.getBoundingClientRect().height);
          return {
            scrollWidth: doc.scrollWidth,
            innerWidth: window.innerWidth,
            unnamedButtons,
            treeRows,
          };
        });

        expect(
          metrics.scrollWidth,
          `${route.name} não deve rolar horizontalmente`,
        ).toBeLessThanOrEqual(metrics.innerWidth + 1);
        expect(metrics.unnamedButtons, `${route.name}: botões sem nome`).toEqual([]);
        if (route.name !== 'configuracoes' && metrics.treeRows.length > 0) {
          for (const height of metrics.treeRows) {
            expect(height).toBeGreaterThanOrEqual(26);
            expect(height).toBeLessThanOrEqual(30);
          }
        }
      }
    });
  }
});

test('tema Hack The Box aplica paleta, persiste e sobrevive a reload', async ({
  page,
}) => {
  await page.goto('/#/settings/appearance', { waitUntil: 'networkidle' });
  await page.getByRole('combobox', { name: 'Tema', exact: true }).selectOption('hackthebox');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'hackthebox');
  const accent = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--vb-accent').trim(),
  );
  expect(accent).toBe('#9fef00');

  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'hackthebox');
  await expect(page.getByRole('combobox', { name: 'Tema', exact: true })).toHaveValue(
    'hackthebox',
  );
});

test('paleta busca nota e abre em aba; comandos abrem grafo', async ({ page }) => {
  await page.goto('/#/', { waitUntil: 'networkidle' });
  await page.keyboard.press('Control+k');
  const search = page.getByRole('textbox', { name: 'Buscar notas' });
  await expect(search).toBeVisible();
  await search.fill('Atlas');
  await page.getByRole('option', { name: /Atlas/ }).first().click();
  await expect(page).toHaveURL(/#\/note\/Projetos\/Atlas\.md/);
  await expect(page.getByRole('tab', { name: /Atlas/ })).toBeVisible();
  await expect(page.getByLabel('Título da nota')).toHaveValue('Atlas');

  await page.keyboard.press('Control+Shift+P');
  await expect(page.getByRole('textbox', { name: 'Paleta de comandos' })).toBeVisible();
  await page.getByRole('option', { name: /Abrir grafo/ }).click();
  await expect(page).toHaveURL(/#\/graph/);
  await expect(page.getByRole('button', { name: /Filtros/ })).toBeVisible();
});

test('abre linha da database em peek e permite fechar', async ({ page }) => {
  await page.goto('/#/database/Projetos.vbase', { waitUntil: 'networkidle' });
  const row = page.locator('tbody tr').first();
  await expect(row).toBeVisible();
  await row.locator('td').nth(1).click({ position: { x: 4, y: 8 } });
  const peek = page.getByRole('complementary', { name: 'Detalhes da linha' });
  await expect(peek).toBeVisible();
  await expect(peek.getByText(/Projetos\//).first()).toBeVisible();
  await peek.getByRole('button', { name: 'Fechar detalhes da linha' }).last().click();
  await expect(peek).toHaveCount(0);
});

test('cria nota, renomeia com dry-run e manda para a lixeira', async ({ page }) => {
  await page.goto('/#/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Nova nota' }).first().click();
  await page.getByLabel('Título da nota').fill('Nota E2E Redesign');
  await page.getByRole('button', { name: 'Criar', exact: true }).click();
  await expect(page).toHaveURL(/Nota%20E2E%20Redesign|Nota E2E Redesign/);
  const title = page.getByLabel('Título da nota');
  await expect(title).toHaveValue('Nota E2E Redesign');

  // Edição com autosave: o estado muda e persiste após reload.
  const editor = page.locator('textarea');
  await editor.fill('# Nota E2E Redesign\n\nTexto salvo pelo autosave.');
  await expect(page.locator('[data-save-status="true"]')).toHaveText(/Salvo/, {
    timeout: 10_000,
  });
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('textarea')).toHaveValue(/Texto salvo pelo autosave/);

  // Renomear exige pré-visualização (dry-run) antes de confirmar.
  await page.keyboard.press('F2');
  const rename = page.getByRole('dialog', { name: 'Mover ou renomear nota' });
  await expect(rename).toBeVisible();
  await rename.getByLabel('Novo caminho').fill('Nota E2E Renomeada');
  await rename.getByRole('button', { name: 'Pré-visualizar alterações' }).click();
  await expect(rename.getByText(/Pré-visualização:/)).toBeVisible();
  await rename.getByRole('button', { name: 'Confirmar e mover' }).click();
  await expect(page).toHaveURL(/Nota%20E2E%20Renomeada|Nota E2E Renomeada/);

  // Lixeira com confirmação.
  await page.keyboard.press('Delete');
  const trash = page.getByRole('dialog', { name: 'Mover para a lixeira' });
  await expect(trash).toBeVisible();
  await trash.getByRole('button', { name: 'Mover para a lixeira' }).click();
  await expect(trash).toHaveCount(0);
  await expect(page.getByRole('treeitem', { name: /Nota E2E Renomeada/ })).toHaveCount(0);
});
