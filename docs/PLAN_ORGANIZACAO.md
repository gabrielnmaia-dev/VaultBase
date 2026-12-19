# Plano de organização do repositório e CI — VaultBase

**Status:** rascunho — aguardando aprovação antes de qualquer alteração.

Este plano organiza os workflows do GitHub Actions, corrige falhas do CI e
prepara o repositório para a primeira release (v0.1.0), **sem criar tags nem
releases reais** e **sem push na main**. Todo o trabalho será feito na branch
`chore/organiza-projeto` e submetido como pull request.

Regras inegociáveis deste plano:
- Nada de skip/xfail novos, `continue-on-error` para mascarar erro, remoção de
  jobs ou afrouxamento de checagem só para passar.
- Nada de refatorações grandes nem mover pastas principais (backend, frontend,
  src-tauri). Sugestões de reestruturação vão apenas para
  `docs/ESTRUTURA_FUTURA.md`.
- Documentos antigos nunca são apagados: vão para `docs/historico/`.
- Sem secrets novos, permissions mínimas, actions fixadas por hash de commit.
- Um commit por mudança (Conventional Commits em português).

---

## P0 — CI verde (destravar diagnóstico e corrigir falhas)

### P0.1 — Workflows: shell padrão e concorrência
Em TODOS os workflows (`tests.yml`, `aur-lint.yml`, `release.yml`):
- Adicionar `defaults.run.shell: bash` (no Windows usa o Git Bash do runner).
- Adicionar `concurrency` com `cancel-in-progress: true` para branches (evita
  execuções antigas concorrendo com novas no mesmo branch/PR).

### P0.2 — Captura de saída para diagnóstico (sem depender do gh)
Cada passo de teste/build grava a saída num arquivo:
```bash
... 2>&1 | tee passo.log; exit ${PIPESTATUS[0]}
```
Logo depois, um passo `if: failure()` escreve no `$GITHUB_STEP_SUMMARY`:
- Nome do job/passo, sistema operacional e últimas 80 linhas do log (bloco de
  código).
- Sobe o log completo como artefato com retenção de 7 dias.

Isso permite ler o Summary no navegador e colar aqui para próxima iteração.

### P0.3 — Reprodução local antes de push (Linux)
Rodar localmente, ANTES de cada push:
- `pytest` (backend)
- `ruff check .` e `ruff format --check .` (lint/format)
- `npm run lint`, `npm run test`, `npm run build` (frontend)
- `makepkg` num container `archlinux:latest` via Docker (se Docker estiver
  disponível)

Só o que for específico de Windows depende do CI.

### P0.4 — Correções de falhas conhecidas (análise estática)

**a) `check-versions` falha em push para `main` (recebe `main` em vez de tag)**
- O job `check-versions` no `release.yml` recebe `${{ github.ref_name }}`, que
  em push para branch é `main`, não `v0.1.0`. A comparação com a tag falha.
- Correção: o job `check-versions` só deve rodar quando
  `startsWith(github.ref, 'refs/tags/v')`, ou pular a comparação com tag quando
  não é tag.

**b) `sudo` pode não existir nos runners/containers**
- Runners Ubuntu recentes rodam como root; `sudo` pode não estar instalado.
- Container `archlinux:latest` pode não ter `sudo`.
- Correção: remover `sudo` nos passos Linux (usar comando direto; já é root).

### P0.5 — Bug do Windows: kanban grupo "feito" com contagem 0 após PATCH
- Reproduzir com prints de diagnóstico no resumo do CI (já existe
  `tests/test_diag_windows.py`).
- Confirmar causa: (a) caminho normalizado diferente no índice
  (barra invertida/maiúsculas), (b) índice desatualizado por granularidade do
  mtime, (c) outra.
- Corrigir a causa raiz com testes de regressão que falhem no Windows **antes**
  da correção.
- Revisar testes de sidecar que pulam no Windows (`test_sidecar.py` usa
  `signal.SIGTERM/SIGINT`) e documentar o que fica sem cobertura automática.

### P0.6 — aur-lint (workflow próprio)
- Git instalado **antes** do `actions/checkout` no container.
- `safe.directory` para o workspace.
- Checagem do `.deb` com `curl -fsSL -r 0-0 -o /dev/null <URL>` (segue
  redirecionamento, não usa HEAD).
- `namcap` com lista de exceções documentada.
- Resolução de todas as dependências com `pacman -Sp` (sem `optdepends`).

### P0.7 — release.yml
- Sidecar construído **antes** do `tauri build`.
- `--bundles` com mais de um alvo (se aplicável).
- `npm ci` com `package-lock.json` em dia.
- Caminhos corretos dos artefatos no upload.
- `publish` e `arch-package-test` **nunca** rodam em branch/PR (só em tags
  `v*` ou `workflow_dispatch`).

### P0.8 — Validação de YAML
- Validar todos os YAML com `actionlint` (ou equivalente) e mostrar a saída.

---

## P1 — Workflows organizados (três workflows, responsabilidades separadas)

| Workflow | Arquivo | Gatilhos | Responsabilidade |
|---|---|---|---|
| Testes | `.github/workflows/tests.yml` | push, pull_request | `pytest` + `ruff` e `vitest` + `lint` + build do front, em `ubuntu-22.04` e `windows-latest` |
| AUR lint | `.github/workflows/aur-lint.yml` | push/PR `packaging/aur/**`, `workflow_dispatch` | Lint do PKGBUILD do AUR (sem release publicada) |
| Release | `.github/workflows/release.yml` | tags `v*`, `workflow_dispatch` | Builds, publish, arch-package-test |

### P1.1 — Ensaio sem risco (`dry_run=true`)
- `workflow_dispatch` com input `dry_run=true`: roda a matriz de build e sobe
  os artefatos, mas **pula o `publish`**.

### P1.2 — Tags de pré-lançamento (ex.: `v0.1.0-rc.1`)
- `check_versions.py` aceita o sufixo (`-rc.1`).
- GitHub Release marcada como `pre-release`.
- Fluxo do AUR (update do PKGBUILD e `arch-package-test`) é **pulado** nessas
  tags.

### P1.3 — Validação de YAML
- `actionlint` em todos os workflows; mostrar a saída.

---

## P2 — Documentação e organização

### P2.1 — README.md
- O que é o projeto.
- Instalação: Arch (makepkg a partir do repositório/AUR), AppImage (precisa de
  `fuse2`/`libfuse2`), `.deb` (Debian/Ubuntu), Windows (aviso do SmartScreen
  porque o instalador não é assinado).
- Desenvolvimento: `docker compose` + `npm run tauri dev`.
- Como rodar os testes.
- Como gerar os pacotes.

### P2.2 — `docs/README.md` como índice
- Índice de todos os documentos em `docs/`.

### P2.3 — Mover planos antigos para `docs/historico/`
- Mover `docs/PLAN.md`, `docs/PLAN_FASE3.md`, `docs/PLAN_WINDOWS.md`,
  `docs/PLAN_RELEASE.md` (e similares) para `docs/historico/`, mantendo os
  links. Nunca apagar conteúdo.

### P2.4 — Makefile (ou justfile)
- Alvos simples: `dev`, `test`, `lint`, `build-sidecar`, `build-app`,
  `bump VERSION=x.y.z`.

### P2.5 — `CONTRIBUTING.md`
- Curto: como abrir PR, convenções de commits, como rodar testes localmente.

### P2.6 — `CHANGELOG.md`
- Atualizado (formato Keep a Changelog).

### P2.7 — `.editorconfig`
- Adicionar para padronizar indentação/fim de linha.

### P2.8 — `.gitignore` revisado
- Sem binários gerados, sem índices SQLite, sem vaults de teste, sem `.build/`,
  sem `target/`, sem `binaries/`.

### P2.9 — `LICENSE`
- Confirmar que existe. Se ainda tiver `CHANGEME`, deixar aviso claro e listar
  onde mais a licença precisa constar (PKGBUILD, `package.json`,
  `Cargo.toml`).

---

## P3 — Sugestões (não implementar agora)

- `docs/ESTRUTURA_FUTURA.md`: sugestões de reestruturação de pastas, separação
  de repositórios, etc. Não tocar em nada agora.

---

## Passos e commits (previsíveis)

1. **docs** — `docs/PLAN_ORGANIZACAO.md` (este plano). Commit:
   `docs: planeja organizacao do repositorio e CI`.
2. **P0.1** — `defaults.run.shell: bash` + `concurrency` em todos os workflows.
   Commit: `ci: padroniza shell bash e concorrencia nos workflows`.
3. **P0.2** — Captura de saída (`tee passo.log` + `$GITHUB_STEP_SUMMARY` +
   artefato de log) em passos de teste/build.
   Commit: `ci: adiciona captura de saida para diagnostico de falhas`.
4. **P0.4a** — Corrigir `check-versions` para não falhar em push para `main`.
   Commit: `fix(ci): check-versions so compara versao em tags`.
5. **P0.4b** — Remover `sudo` desnecessário nos runners Linux/container Arch.
   Commit: `fix(ci): remove sudo desnecessario nos passos Linux`.
6. **P0.5** — Diagnosticar e corrigir bug do Windows (kanban "feito" 0 após
   PATCH), com teste de regressão que falhe no Windows antes da correção.
   Commit: `fix(windows): kanban grupo feito apos PATCH` + teste de regressão.
7. **P0.6** — `aur-lint.yml` como workflow próprio com todos os requisitos.
   Commit: `ci: separa aur-lint em workflow proprio`.
8. **P0.7** — `release.yml`: sidecar antes do tauri build, caminhos de
   artefatos, publish/arch-package-test so em tags.
   Commit: `fix(ci): release.yml sidecar antes do build e publish so em tags`.
9. **P0.8** — Validar YAML com actionlint e mostrar saída.
   Commit: `ci: valida workflows com actionlint`.
10. **P1.1/P1.2** — `workflow_dispatch` com `dry_run=true`; suporte a tags
    `*-rc.*` (pre-release, pula fluxo AUR).
    Commit: `feat(ci): ensaio dry_run e suporte a tags rc`.
11. **P2** — Documentação e organização (README, docs/README.md, historico,
    Makefile, CONTRIBUTING.md, CHANGELOG.md, .editorconfig, .gitignore, LICENSE).
    Commit: `docs: organiza documentacao e adiciona Makefile/CONTRIBUTING`.
12. **P3** — `docs/ESTRUTURA_FUTURA.md` com sugestões.
    Commit: `docs: adiciona ESTRUTURA_FUTURA.md com sugestoes`.

---

## Limitações declaradas

- Não há máquina Windows local; falhas específicas do Windows só podem ser
  confirmadas no CI (`windows-latest`).
- `gh` não está instalado/autenticado neste ambiente; não consigo ler logs
  reais do GitHub Actions. O diagnóstico acima é baseado em análise estática e
  precisa ser confirmado com os logs reais.
- Não consigo rodar `actionlint` localmente sem instalar binário; tentarei
  baixá-lo, mas se não for possível, validarei o YAML com Python e mostrarei a
  saída.

---

## Definição de pronto (entrega final)

- [ ] Branch `chore/organiza-projeto` criada a partir de `main`.
- [ ] Todos os workflows verdes em push/PR (sem tags/releases).
- [ ] Tabela por workflow com status final, link da última execução verde,
      causa raiz de cada falha corrigida e o commit.
- [ ] Checklist exato dos comandos para: ensaiar com `v0.1.0-rc.1`, conferir
      artefatos e publicar a `v0.1.0` de verdade.
- [ ] Lista do que não foi validado e por quê.
- [ ] Lista do que fica com o usuário (licença, conta do AUR, primeira tag).
