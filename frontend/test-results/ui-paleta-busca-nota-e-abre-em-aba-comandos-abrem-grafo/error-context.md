# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: ui.spec.ts >> paleta busca nota e abre em aba; comandos abrem grafo
- Location: e2e/ui.spec.ts:94:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('textbox', { name: 'Paleta de comandos' })
Expected: visible
Timeout: 8000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('textbox', { name: 'Paleta de comandos' }) with timeout 8000ms
  - waiting for getByRole('textbox', { name: 'Paleta de comandos' })

```

```yaml
- main:
  - article: Salvo
- contentinfo "Barra de status": Salvo
- dialog "Paleta de comandos":
  - heading "Paleta de comandos" [level=2]
  - textbox "Digite um comando…"
  - button "Fechar paleta": ×
  - listbox "Comandos":
    - option "Nova nota Ctrl/Cmd+N" [selected]
    - option "Abrir grafo"
    - option "Alternar para tema claro"
    - option "Reindexar vault"
    - option "Abrir configurações Ctrl/Cmd+,"
    - option "Trocar vault… Aplicativo desktop"
  - text: ↑ ↓ navegar Enter abrir · Esc fechar
```

# Test source

```ts
  6   |   { name: 'grafo', hash: '#/graph' },
  7   |   { name: 'configuracoes', hash: '#/settings/appearance' },
  8   |   { name: 'database', hash: '#/database/Projetos.vbase' },
  9   | ];
  10  | 
  11  | test.describe('visual lint e shell', () => {
  12  |   for (const viewport of [
  13  |     { width: 1280, height: 720 },
  14  |     { width: 1920, height: 1080 },
  15  |   ]) {
  16  |     test(`sem overflow, botões nomeados e árvore 28px em ${viewport.width}px`, async ({
  17  |       page,
  18  |     }) => {
  19  |       await page.setViewportSize(viewport);
  20  |       for (const route of ROUTES) {
  21  |         await page.goto(`/${route.hash}`, { waitUntil: 'networkidle' });
  22  |         await page.waitForTimeout(150);
  23  | 
  24  |         // Nunca exibe o texto antigo duplicado.
  25  |         await expect(page.getByText('Nenhuma aba aberta')).toHaveCount(0);
  26  | 
  27  |         const metrics = await page.evaluate(() => {
  28  |           const doc = document.documentElement;
  29  |           const unnamedButtons = Array.from(
  30  |             document.querySelectorAll<HTMLElement>('button'),
  31  |           )
  32  |             .filter((el) => {
  33  |               const rect = el.getBoundingClientRect();
  34  |               const visible =
  35  |                 rect.width > 0 &&
  36  |                 rect.height > 0 &&
  37  |                 getComputedStyle(el).visibility !== 'hidden';
  38  |               if (!visible) return false;
  39  |               const name =
  40  |                 el.getAttribute('aria-label') ||
  41  |                 el.getAttribute('title') ||
  42  |                 el.textContent?.trim() ||
  43  |                 '';
  44  |               return name.length === 0;
  45  |             })
  46  |             .map((el) => el.outerHTML.slice(0, 120));
  47  |           const treeRows = Array.from(
  48  |             document.querySelectorAll<HTMLElement>('[data-tree-row]'),
  49  |           )
  50  |             .filter((el) => el.getBoundingClientRect().height > 0)
  51  |             .map((el) => el.getBoundingClientRect().height);
  52  |           return {
  53  |             scrollWidth: doc.scrollWidth,
  54  |             innerWidth: window.innerWidth,
  55  |             unnamedButtons,
  56  |             treeRows,
  57  |           };
  58  |         });
  59  | 
  60  |         expect(
  61  |           metrics.scrollWidth,
  62  |           `${route.name} não deve rolar horizontalmente`,
  63  |         ).toBeLessThanOrEqual(metrics.innerWidth + 1);
  64  |         expect(metrics.unnamedButtons, `${route.name}: botões sem nome`).toEqual([]);
  65  |         if (route.name !== 'configuracoes' && metrics.treeRows.length > 0) {
  66  |           for (const height of metrics.treeRows) {
  67  |             expect(height).toBeGreaterThanOrEqual(26);
  68  |             expect(height).toBeLessThanOrEqual(30);
  69  |           }
  70  |         }
  71  |       }
  72  |     });
  73  |   }
  74  | });
  75  | 
  76  | test('tema Hack The Box aplica paleta, persiste e sobrevive a reload', async ({
  77  |   page,
  78  | }) => {
  79  |   await page.goto('/#/settings/appearance', { waitUntil: 'networkidle' });
  80  |   await page.getByRole('combobox', { name: 'Tema', exact: true }).selectOption('hackthebox');
  81  |   await expect(page.locator('html')).toHaveAttribute('data-theme', 'hackthebox');
  82  |   const accent = await page.evaluate(() =>
  83  |     getComputedStyle(document.documentElement).getPropertyValue('--vb-accent').trim(),
  84  |   );
  85  |   expect(accent).toBe('#9fef00');
  86  | 
  87  |   await page.reload({ waitUntil: 'networkidle' });
  88  |   await expect(page.locator('html')).toHaveAttribute('data-theme', 'hackthebox');
  89  |   await expect(page.getByRole('combobox', { name: 'Tema', exact: true })).toHaveValue(
  90  |     'hackthebox',
  91  |   );
  92  | });
  93  | 
  94  | test('paleta busca nota e abre em aba; comandos abrem grafo', async ({ page }) => {
  95  |   await page.goto('/#/', { waitUntil: 'networkidle' });
  96  |   await page.keyboard.press('Control+k');
  97  |   const search = page.getByRole('textbox', { name: 'Buscar notas' });
  98  |   await expect(search).toBeVisible();
  99  |   await search.fill('Atlas');
  100 |   await page.getByRole('option', { name: /Atlas/ }).first().click();
  101 |   await expect(page).toHaveURL(/#\/note\/Projetos\/Atlas\.md/);
  102 |   await expect(page.getByRole('tab', { name: /Atlas/ })).toBeVisible();
  103 |   await expect(page.getByLabel('Título da nota')).toHaveValue('Atlas');
  104 | 
  105 |   await page.keyboard.press('Control+Shift+P');
> 106 |   await expect(page.getByRole('textbox', { name: 'Paleta de comandos' })).toBeVisible();
      |                                                                           ^ Error: expect(locator).toBeVisible() failed
  107 |   await page.getByRole('option', { name: /Abrir grafo/ }).click();
  108 |   await expect(page).toHaveURL(/#\/graph/);
  109 |   await expect(page.getByRole('button', { name: /Filtros/ })).toBeVisible();
  110 | });
  111 | 
  112 | test('abre linha da database em peek e permite fechar', async ({ page }) => {
  113 |   await page.goto('/#/database/Projetos.vbase', { waitUntil: 'networkidle' });
  114 |   const row = page.locator('tbody tr').first();
  115 |   await expect(row).toBeVisible();
  116 |   await row.locator('td').nth(1).click({ position: { x: 4, y: 8 } });
  117 |   const peek = page.getByRole('complementary', { name: 'Detalhes da linha' });
  118 |   await expect(peek).toBeVisible();
  119 |   await expect(peek.getByText(/Projetos\//).first()).toBeVisible();
  120 |   await peek.getByRole('button', { name: 'Fechar detalhes da linha' }).last().click();
  121 |   await expect(peek).toHaveCount(0);
  122 | });
  123 | 
  124 | test('cria nota, renomeia com dry-run e manda para a lixeira', async ({ page }) => {
  125 |   await page.goto('/#/', { waitUntil: 'networkidle' });
  126 |   await page.getByRole('button', { name: 'Nova nota' }).first().click();
  127 |   await page.getByLabel('Título da nota').fill('Nota E2E Redesign');
  128 |   await page.getByRole('button', { name: 'Criar', exact: true }).click();
  129 |   await expect(page).toHaveURL(/Nota%20E2E%20Redesign|Nota E2E Redesign/);
  130 |   const title = page.getByLabel('Título da nota');
  131 |   await expect(title).toHaveValue('Nota E2E Redesign');
  132 | 
  133 |   // Edição com autosave: o estado muda e persiste após reload.
  134 |   const editor = page.locator('textarea');
  135 |   await editor.fill('# Nota E2E Redesign\n\nTexto salvo pelo autosave.');
  136 |   await expect(page.locator('[data-save-status="true"]')).toHaveText(/Salvo/, {
  137 |     timeout: 10_000,
  138 |   });
  139 |   await page.reload({ waitUntil: 'networkidle' });
  140 |   await expect(page.locator('textarea')).toHaveValue(/Texto salvo pelo autosave/);
  141 | 
  142 |   // Renomear exige pré-visualização (dry-run) antes de confirmar.
  143 |   await page.keyboard.press('F2');
  144 |   const rename = page.getByRole('dialog', { name: 'Mover ou renomear nota' });
  145 |   await expect(rename).toBeVisible();
  146 |   await rename.getByLabel('Novo caminho').fill('Nota E2E Renomeada');
  147 |   await rename.getByRole('button', { name: 'Pré-visualizar alterações' }).click();
  148 |   await expect(rename.getByText(/Pré-visualização:/)).toBeVisible();
  149 |   await rename.getByRole('button', { name: 'Confirmar e mover' }).click();
  150 |   await expect(page).toHaveURL(/Nota%20E2E%20Renomeada|Nota E2E Renomeada/);
  151 | 
  152 |   // Lixeira com confirmação.
  153 |   await page.keyboard.press('Delete');
  154 |   const trash = page.getByRole('dialog', { name: 'Mover para a lixeira' });
  155 |   await expect(trash).toBeVisible();
  156 |   await trash.getByRole('button', { name: 'Mover para a lixeira' }).click();
  157 |   await expect(trash).toHaveCount(0);
  158 |   await expect(page.getByRole('treeitem', { name: /Nota E2E Renomeada/ })).toHaveCount(0);
  159 | });
  160 | 
```