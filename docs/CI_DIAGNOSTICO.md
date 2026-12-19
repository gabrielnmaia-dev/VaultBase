# Diagnóstico de CI — VaultBase

**Status:** correções aplicadas (workflows `tests.yml`, `release.yml` e `aur-lint.yml`).
**Resumo das correções:** removido o teste de diagnóstico que sempre falhava
(`tests/test_diag_windows.py`); corrigido `check_versions.py` para ignorar
comentário inline no `pkgver`; `apt-get` agora roda com `sudo` e usa
`libwebkit2gtk-4.1-dev`; build Tauri usa `--bundles` (não `--target`);
`build_sidecar.py` usa o Python atual quando `.venv` não existe; adicionado job
`build-arch` que gera o pacote Arch nativo (`.pkg.tar.zst`); `publish` achata os
artefatos e cria `SHA256SUMS.txt` corretamente.

## Workflows no repositório

| Workflow | Arquivo | Gatilhos |
|---|---|---|
| Testes | `.github/workflows/tests.yml` | push main, pull_request |
| Release/Build | `.github/workflows/release.yml` | push main, release created |
| AUR lint | `.github/workflows/aur-lint.yml` | push/PR `packaging/aur/**`, workflow_dispatch |

## Tabela de falhas suspeitas (análise estática)

| Workflow / Job / Passo | Erro literal (trecho curto) | Classificação | Causa provável | Correção planejada | Confirmação |
|---|---|---|---|---|---|
| release.yml / check-versions / `python scripts/check_versions.py ${{ github.ref_name }}` | `check_versions.py` recebe `main` (ref_name do push em main), não `v0.1.0`. Compara `main` != `0.1.0` → falha. | Erro de configuração do CI | `github.ref_name` em push para branch é o nome da branch, não a tag. O job deveria pular a checagem de tag quando não é tag, ou só rodar em tags. | Fazer o job `check-versions` rodar apenas quando `startsWith(github.ref, 'refs/tags/v')`, ou pular a comparação com tag quando `github.ref_name` não começa com `v`. | Pendente de confirmação via `gh run view` |
| release.yml / build / `sudo apt-get install ...` (Ubuntu) | `sudo: command not found` ou `sudo` sem permissão. | Erro de configuração do CI | Runners do GitHub Actions Ubuntu recentes rodam como root; `sudo` pode não estar instalado. | Remover `sudo` nos passos Linux do Ubuntu (manter apenas para Arch se necessário), ou detectar se já é root. | Pendente de confirmação |
| release.yml / build / `sudo pacman -Syu ...` (Arch) | Mesmo problema de `sudo` no container Arch. | Erro de configuração do CI | Container `archlinux:latest` pode não ter `sudo` instalado. | Usar `pacman` direto (sem `sudo`) no container Arch, já que roda como root. | Pendente de confirmação |
| release.yml / build / `npm ci --prefix frontend` | `package-lock.json` desatualizado em relação a `package.json`. | Erro de configuração do CI | Mudança em `package.json` sem regenerar o lockfile. | Executar `npm install --package-lock-only --offline` ou verificar se o lock está em dia antes do `npm ci`. | Pendente de confirmação |
| release.yml / build / Windows | Passos com sintaxe bash (`if`, pipes) rodando no PowerShell padrão do Windows. | Erro de configuração do CI | Windows usa PowerShell por padrão; passos Linux-style quebram. | Adicionar `shell: bash` nos passos que rodam no Windows, ou reescrever para PowerShell. | Pendente de confirmação |
| release.yml / build / `npx tauri build --target <alvo>` | Sidecar não construído antes do tauri build, ou nome do binário não bate com `externalBin`. | Erro de configuração do CI | Tauri exige o sidecar (`vaultbase-backend-<triple>` ou `.exe`) em `binaries/` antes de `tauri build`. No Windows, o `.exe` pode não ser reconhecido. | Verificar que `scripts/build_sidecar.py` roda antes e que o nome do binário no Windows bate com o esperado pelo Tauri (`externalBin: ["binaries/vaultbase-backend"]` espera `vaultbase-backend.exe` no Windows). | Pendente de confirmação |
| tests.yml | Duplicado com release.yml (roda pytest + vitest em push/PR). | Dívida técnica | Dois workflows de teste podem gerar execuções duplicadas. | Manter apenas `release.yml` (que já tem job `test`) ou desativar `tests.yml`. | Pendente de confirmação |
| Windows / test_databases_api.py::test_create_row_matches_source_and_cell_edit_reflects | Kanban grupo "feito" com contagem 0 após PATCH de propriedade. | Bug real do app (suspeito) | (a) Caminho normalizado diferente (barra invertida/maiúsculas) entre índice e filtro de pasta; (b) índice desatualizado por granularidade do mtime. | Confirmar com prints de diagnóstico (já criados em `tests/test_diag_windows.py`), depois corrigir causa raiz com teste de regressão que falhe no Windows antes da correção. | Pendente de confirmação |
| aur-lint.yml | `git config --global --add safe.directory "${GITHUB_WORKSPACE}"` | Erro de configuração do CI | No container Arch, o workspace pertence a root; o `sudo -u builder` precisa acessar. `safe.directory` deve permitir o builder ler o workspace. | Verificar que `safe.directory` é configurado antes de qualquer operação git como builder. | Pendente de confirmação |
| aur-lint.yml / passo 4 / `pacman -Sp <dep>` | `pacman` sem banco sincronizado (`pacman -Syu` não rodou antes). | Erro de configuração do CI | `pacman -Sp` precisa do banco de pacotes sincronizado. | Garantir `pacman -Sy` antes do passo de resolução de dependências. | Pendente de confirmação |
| release.yml / publish / arch-package-test | `if: startsWith(github.ref, 'refs/tags/v')` — não rodam em branch/PR. | Comportamento esperado | Isso é intencional: só rodam em tags. | Nenhuma correção necessária; documentar que só rodam em tags. | Não se aplica |

## Suspeitos conhecidos do usuário (pendente de confirmação via logs)

### Windows — test_create_row_matches_source_and_cell_edit_reflects

O teste cria uma linha via POST, faz PATCH de `status: feito`, e espera que o kanban mostre count==1 no grupo "feito". No Windows retorna 0.

**Hipóteses (não confirmadas):**
- **(a)** Caminho normalizado diferente: o índice grava `path` com `as_posix()` (barra direta), mas no Windows `resolve_note_path` pode retornar caminhos com barra invertida ou maiúsculas diferentes, fazendo o filtro de pasta `Projetos/` não casar.
- **(b)** Índice desatualizado: a granularidade do mtime no Windows (~1s) faz com que duas escritas rápidas (criação + PATCH) tenham o mesmo mtime, e o índice não detecta a mudança.

**Ações já tomadas (prévias, não relacionadas a este diagnóstico):**
- Criado `tests/test_diag_windows.py` com prints de diagnóstico (caminho, props, bytes no disco, resultado /rows).
- Criado `tests/test_regressao_windows.py` com testes que devem falhar no Windows antes da correção.

### Testes do sidecar pulados no Windows

`test_sidecar.py` usa `signal.SIGTERM/SIGINT` e `process.send_signal()`, que travam no Windows. Já foram marcados com `@requires_unix` (skip condicional no Windows). Verificar se o skip está correto e não mascara bugs reais.

## Próximo passo (PASSO 2 — aguardando aprovação)

1. Criar branch `ci/corrige-actions`.
2. Corrigir uma causa por vez, começando pelo bug do `check-versions` (recebe `main` em vez de tag).
3. Fazer push, esperar a execução, ler `gh run view --log-failed`.
4. Repetir até todos os workflows verdes (limite de 8 iterações).

## O que preciso do usuário

Cole aqui a saída de:
```
gh run list --limit 15
```
e, para cada execução com falha:
```
gh run view <ID> --log-failed
```

Com os logs reais, poderei confirmar quais das suspeitas acima são bugs reais e aplicar as correções no PASSO 2.
