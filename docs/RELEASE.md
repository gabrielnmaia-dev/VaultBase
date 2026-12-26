# RELEASE — Fluxo completo de releases e distribuição do VaultBase

Este documento descreve o fluxo de ponta a ponta para fazer uma release do
VaultBase:

1. `bump_version.py <x.y.z>` — atualiza a versão em todos os artefatos.
2. Atualizar `CHANGELOG.md` com a seção da versão.
3. Commit e push na `main` (ou, opcionalmente, commit + tag `v<x.y.z>` e push
   com `--tags`). O workflow cria/atualiza automaticamente a tag `v<versão>` e a
   GitHub Release a partir de `app/__version__.py`.
4. CI roda `check_versions.py`, testes (Linux + Windows), builds
   (AppImage, deb, pacman nativo do Arch, NSIS) e o job `publish` (GitHub
   Release com `SHA256SUMS.txt`).
5. `update_pkgbuild.sh <versão>` — atualiza o PKGBUILD do AUR a partir do
   `.deb` da release.
6. Push manual para o AUR (sem chave SSH no CI).

Artefatos publicados na release (nomes padronizados):
- `vaultbase-<versão>-amd64.AppImage`
- `vaultbase-<versão>-amd64.deb`
- `vaultbase-bin-<versão>-1-x86_64.pkg.tar.zst` (Arch nativo, job `build-arch`)
- `vaultbase-<versão>-x64-setup.exe`
- `SHA256SUMS.txt`

Ficam **fora de escopo**: assinatura de código, auto-update, macOS, Flatpak,
Snap e publicação automática no AUR.

## Jobs de validação do pacote AUR

Dois jobs do CI validam o pacote AUR em níveis diferentes:

### `aur-lint` (roda em todo push/PR que altere `packaging/aur/**`)

Valida o PKGBUILD **sem precisar de uma release publicada**:

1. `bash -n PKGBUILD` — sintaxe do PKGBUILD.
2. `namcap PKGBUILD` — erros falham o job; avisos documentados são ignorados.
3. `.SRCINFO` sincronizado — regenera com `makepkg --printsrcinfo` e falha se houver diferença (`diff -u` contra o arquivo commitado).
4. Todas as dependências resolvem — `depends` e `makedepends` do `.SRCINFO` (sem operadores de versão) são verificadas com `pacman -Sp`; qualquer "alvo não encontrado" falha o job. `optdepends` não entra nessa checagem.
5. `pkgver` bate com a versão do projeto — compara com `scripts/check_versions.py`.
6. Avisos — `sha256sums` ainda `SKIP` ou `license` ainda `CHANGEME` geram warning.

### `arch-package-test` (roda apenas após uma release publicada)

Valida o pacote **contra a release publicada** no GitHub:

1. Verifica se o `.deb` da tag existe (falha com mensagem clara se não existir).
2. Constrói com `makepkg -s --noconfirm` no container Arch.
3. `namcap` no PKGBUILD e no pacote `.pkg.tar.zst`.
4. Instala com `pacman -U`.
5. Verifica `ldd` do binário principal e do sidecar (sem bibliotecas "not found").
6. Confere arquivos instalados nos caminhos esperados.
7. Testa o sidecar (`/health` com/sem token, `/version`).
8. Teste de escrita básica em vault temporária.
9. Teste gráfico opcional com `xvfb-run` (`continue-on-error`).

Em resumo: `aur-lint` captura problemas de PKGBUILD antes de qualquer release; `arch-package-test` valida o pacote final já publicado.

### Excecoes aceitas pelo `namcap PKGBUILD`

O job `aur-lint` falha se o `namcap PKGBUILD` retornar codigo de saida != 0 **ou**
se encontrar termos como `error:`, `WARNING:.*not found` ou `dependency.*not found`.
Avisos aceitaveis (ignorados) sao:

| Aviso do namcap | Por que e aceito |
|---|---|
| `PKGBUILD ... is not a valid PKGBUILD` | Nao acontece se o passo anterior `bash -n` passou. |
| `Reference to ... in PKGBUILD is not a variable` | Nao se aplica ao PKGBUILD atual (nao usamos variaveis na fonte). |
| `Referencia ao campo license com CHANGEME` | Tratado separadamente na checagem 6 (warning, nao erro). |
| `sha256sums esta como SKIP` | Tratado separadamente na checagem 6 (warning, nao erro). |

Se um aviso novo aparecer que nao esteja nesta lista, avalie se ele e realmente um
problema do PKGBUILD antes de adicionar como excecao.

---

## Fluxo de release (passo a passo)

### 1. Bump da versão

```bash
# Escolha a nova versao (sem prefixo v)
python scripts/bump_version.py 0.2.0

# Verifica que todas as versoes estao consistentes
python scripts/check_versions.py
```

Arquivos atualizados:
- `frontend/package.json`
- `frontend/src-tauri/tauri.conf.json`
- `frontend/src-tauri/Cargo.toml`
- `frontend/src-tauri/Cargo.lock`
- `app/__version__.py`
- `packaging/aur/vaultbase-bin/PKGBUILD` (pkgver, se existir)

### 2. Atualizar o CHANGELOG.md

Adicione uma nova seção no topo do `CHANGELOG.md` (formato Keep a Changelog):

```markdown
## [0.2.0] - 2026-12-18

### Adicionado
- ...

### Alterado
- ...

### Corrigido
- ...
```

O corpo da GitHub Release será extraído automaticamente desta seção.

### 3. Commit e push (tag automática)

```bash
git add -A
git commit -m "chore(release): prepara versao 0.2.0"
git push origin main
```

O push na `main` dispara o CI de release. O job `publish` lê a versão de
`app/__version__.py`, cria a tag `v<versão>` (se ainda não existir) apontando
para o commit atual e cria ou atualiza a GitHub Release correspondente.

Também é possível publicar manualmente com tag:

```bash
git tag v0.2.0
git push origin main --tags
```

Reexecuções e novos pushes na mesma versão atualizam título, notas (a partir do
`CHANGELOG.md`) e artefatos da release existente, sem duplicá-la.

### 4. CI: testes, builds e publish

O workflow `.github/workflows/release.yml` roda:

1. **check-versions**: `scripts/check_versions.py v0.2.0` em tags (falha se
   versões divergirem ou não baterem com a tag). Em push para `main` valida
   apenas a consistência interna das versões.
2. **test**: `pytest` + `vitest` em `ubuntu-22.04` e `windows-latest`.
3. **build**: AppImage e deb (Linux) e NSIS (Windows), com nomes padronizados.
4. **build-arch**: compila nativamente em container `archlinux:latest` e gera
   `vaultbase-bin-<versão>-1-x86_64.pkg.tar.zst` com `makepkg`.
5. **publish** (em push na `main`, tags `v*` ou `workflow_dispatch` com
   `dry_run=false`): usa `app/__version__.py` no push da `main` (ou a tag
   informada), baixa artefatos, gera `SHA256SUMS.txt`, cria/atualiza a tag e a
   GitHub Release com todos os pacotes e checksums.

O corpo da release vem da seção correspondente do `CHANGELOG.md`.

Todas as actions estão fixas por hash de commit completo (cadeia de
suprimentos). Para atualizar uma action, consulte o SHA da tag e substitua no
workflow (documentado no topo do `release.yml`).

### 5. Atualizar o pacote AUR (manual)

Após a release estar publicada no GitHub:

```bash
# Baixa o SHA256SUMS.txt da release e atualiza o PKGBUILD
./scripts/update_pkgbuild.sh 0.2.0

# Teste localmente (opcional, em Arch)
cd packaging/aur/vaultbase-bin
makepkg --printsrcinfo > .SRCINFO
makepkg --skipinteg
namcap PKGBUILD
namcap vaultbase-bin-*.pkg.tar.zst

# Push manual para o AUR (sem chave SSH no CI)
git add PKGBUILD .SRCINFO
git commit -m "vaultbase-bin 0.2.0-1"
git push
```

> A publicação no AUR é **manual** pelo mantenedor. Nenhuma chave SSH do AUR
> deve estar no CI.

### 6. Licença

O projeto está licenciado sob **GPL-3.0-only** (`LICENSE`). O campo `license`
do PKGBUILD do AUR e a configuração de bundle do Tauri usam a mesma
identificação SPDX.

---

## Checklist de teste manual do instalador

Execute **em uma máquina limpa** (ou VM), nunca na máquina de desenvolvimento.

### Instalação

- [ ] Baixa o instalador correto para o SO (`.AppImage`, `.deb`, `.pkg.tar.zst`, `.exe`).
- [ ] Arch: `sudo pacman -U vaultbase-bin-<versão>-1-x86_64.pkg.tar.zst` instala
  `/usr/bin/vaultbase`, `/usr/bin/vaultbase-backend` e atalho no menu.
- [ ] `.deb`: instala com `sudo dpkg -i` (ou `apt install ./arquivo.deb`).
- [ ] `.AppImage`: `chmod +x`, executa (exige FUSE 2).
- [ ] `.exe` (NSIS): instala em `currentUser` (sem direitos de admin).
- [ ] Sem assinatura: no Windows, aceita o aviso do SmartScreen ("Executar
  assim mesmo").

### Primeiro uso

- [ ] Abre o app (atalho do menu ou área de trabalho).
- [ ] Tela de boas-vindas aparece (primeira execução).
- [ ] Escolhe uma pasta de vault existente via diálogo nativo.
- [ ] Backend sidecar sobe: o app mostra "Iniciando…" e depois a lista de notas.
- [ ] Última vault escolhida é lembrada ao reabrir o app.

### Funcionamento

- [ ] Lista de notas exibe as notas da vault.
- [ ] Busca (`Ctrl/Cmd+K`) encontra notas pelo título e conteúdo.
- [ ] Abrir uma nota exibe o Markdown renderizado (sem HTML cru interpretado).
- [ ] Wikilinks `[[Nota]]` resolvem e aparecem no grafo.
- [ ] Databases (Tabela/Kanban/Calendário) abrem e exibem linhas.
- [ ] Edição de célula de propriedade grava no frontmatter (corpo da nota
  inalterado, comentários preservados).
- [ ] Editar um `.md` por fora (editor de texto) reflete no app (watcher).

### Encerramento e limpeza (Windows)

- [ ] Fecha o app.
- [ ] Confere no Gerenciador de Tarefas (`tasklist` / `Get-Process`) que não
  sobra `vaultbase-backend.exe` nem `python.exe` órfão.
- [ ] Reabre o app e a última vault volta a funcionar.

### Desinstalação

- [ ] `.deb`: `sudo apt remove vaultbase` remove o app.
- [ ] `.exe` (NSIS): desinstalador do menu/Configurações remove o app.
- [ ] Confere que não sobram arquivos do app em pastas de usuário.

---

## Como reverter uma release

Se algo der errado após publicar:

1. **Apague a tag e a release:**
   ```bash
   git tag -d v0.2.0
   git push origin :refs/tags/v0.2.0
   # Depois apague a release na interface do GitHub (ou com gh release delete)
   ```

2. **Corrija o problema** no código, faça o bump novamente e crie uma nova tag.

3. **AUR:** se o PKGBUILD já foi enviado para o AUR, envie uma nova versão
   com `pkgrel` incrementado (ex.: `0.2.0-2`). Não apague versões antigas do
   AUR sem motivo.

---

## Limitações de ambiente

- Não há máquina Windows local; testes específicos do Windows rodam no CI
  (`windows-latest`).
- Não há chave SSH do AUR; a publicação no AUR é manual pelo mantenedor.
- O teste gráfico no container Arch (`xvfb-run`) é opcional
  (`continue-on-error`) e pode falhar sem drivers de vídeo.
