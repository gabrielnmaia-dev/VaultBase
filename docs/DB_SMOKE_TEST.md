# Roteiro de Smoke Test — Databases (Fase 3)

Execute **sempre** em uma vault temporária (nunca na vault real do usuário).

## 1. Preparação

1. Crie uma pasta temporária (ex.: `/tmp/vb-smoke/vault`) com a subpasta
   `Projetos/` e 2 notas com `tags: [projeto]`, `status`, `prioridade` e `prazo`
   (inclua uma com `prioridade: alta` para validar valor inválido e uma com
   `cliente: [[Outra]]` sem aspas).
2. Suba o backend apontando para essa vault:
   ```bash
   VAULT_PATH=/tmp/vb-smoke/vault DB_PATH=/tmp/vb-smoke/index.db \
     .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```
3. Em outro terminal, suba o front:
   ```bash
   npm --prefix frontend run dev
   ```

## 2. Verificações manuais

- [ ] **Criar database pela barra lateral:** clique em `+` em **Databases**,
  informe nome `Projetos`, pasta `Projetos/` e tag `projeto`. Confirme que
  `Projetos.vbase` foi criado na vault temporária.
- [ ] **`.vbase` isolado:** confirme que `Projetos.vbase` não aparece na lista
  de notas, nem em buscas (`Ctrl/Cmd+K`), nem no grafo global.
- [ ] **Tabela:** abra `Projetos`, valide as colunas, ordenação clicando no
  cabeçalho, selo `inválido` para `prioridade: alta` e leitura da relação sem
  aspas.
- [ ] **Edição de célula:** altere `status`, `prioridade`, `prazo`, `cliente`
  (relação). Abra o arquivo `.md` no disco e confirme que:
  - o corpo da nota não mudou;
  - comentários existentes no frontmatter foram preservados;
  - a relação foi gravada entre aspas (`"[[...]]"`).
- [ ] **Conflito `412`:** edite a nota no disco enquanto a tabela está aberta e
  tente editar a mesma célula sem recarregar. A UI deve reverter o valor e
  mostrar o erro de conflito.
- [ ] **Filtros e Salvar view:** abra **Filtros**, adicione uma regra, valide o
  resultado e clique em **Salvar view**. Recarregue a página e confirme que o
  filtro persistiu no `.vbase`.
- [ ] **Propriedades:** abra **Propriedades**, adicione uma propriedade `select`
  com opções e salve.
- [ ] **Nova linha:** clique em **Nova linha**, crie um item e confirme que a
  nota foi criada em `Projetos/` com `tags: [projeto]`.
- [ ] **Kanban:** mude para a aba **Kanban**, confirme as colunas das opções +
  `Sem valor`, arraste um cartão entre colunas e crie um cartão dentro de uma
  coluna.
- [ ] **Calendário:** mude para a aba **Agenda**, confirme os itens no dia certo
  e clique em um dia para criar uma nova linha com aquela data.
- [ ] **Database inválida:** crie `Quebrada.vbase` com YAML quebrado. Após o
  watcher/reindexar, confirme o ícone de aviso na barra lateral e a lista de
  erros ao abri-la (sem derrubar o resto do app).
