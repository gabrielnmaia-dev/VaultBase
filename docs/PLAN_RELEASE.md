# Plano — Fluxo de releases e distribuição do VaultBase

**Status:** rascunho — aguardando aprovação antes de implementar.

Este plano amplia o escopo do repositório para incluir:

- **Versão única** em todos os artefatos (frontend, Tauri, Cargo, backend, AUR).
- **GitHub Release** com artefatos (AppImage, deb, NSIS .exe) e `SHA256SUMS.txt`.
- **Pacote AUR `vaultbase-bin`** construído a partir do `.deb` da release.
- **Teste do pacote num container Arch** (`arch-package-test`).
- **Decisão de licença** (marcador CHANGEME até o dono escolher).
- **Documentação** (README, docs/RELEASE.md).

Ficam **fora de escopo**: assinatura de código, auto-update, macOS, Flatpak,
Snap e publicação automática no AUR (push manual pelo mantenedor).

---

## A. Versão única (`scripts/bump_version.py` + `scripts/check_versions.py`)

### A.1. `scripts/bump_version.py <x.y.z>`

Atualiza de uma só vez:

1. `frontend/package.json` — campo `version`.
2. `frontend/src-tauri/tauri.conf.json` — campo `version`.
3. `frontend/src-tauri/Cargo.toml` — campo `version` do `[package]`.
4. `frontend/src-tauri/Cargo.lock` — versão do pacote `vaultbase` (gerada via
   `cargo update -p vaultbase --version <x.y.z>` ou edição direta se o cargo não
   suportar de forma determinística).
5. Cria `app/__version__.py` com `__version__ = "x.y.z"`, exposto pelo FastAPI
   (ex.: endpoint `GET /version` ou header).
6. `packaging/aur/vaultbase-bin/PKGBUILD` — campo `pkgver`.

Não aceitar `v` prefixo na CLI (a tag é `v<versão>`, a versão é `x.y.z`).

### A.2. `scripts/check_versions.py`

Falha com código de saída != 0 se as versões divergirem entre si ou da tag
`v<versão>` (quando executado no contexto de uma tag). Rode no CI no início do
`release.yml`, antes de qualquer build.

### A.3. `CHANGELOG.md`

Formato Keep a Changelog. O corpo da GitHub Release deve vir da seção da versão
(entre `## [x.y.z]` e o próximo `## [`).

---

## B. `release.yml`

- `permissions: contents: read` no topo.
- `strategy.fail-fast: false` na matriz.
- Job `test` (pytest + vitest em ubuntu-22.04 e windows-latest).
- Job `build` (appimage, deb, nsis).
- Job `publish`:
  - `needs: build`.
  - Só em tags `v*` (`if: startsWith(github.ref, 'refs/tags/v')`).
  - `permissions: contents: write`.
  - Baixa os artefatos (download do workflow de build ou `actions/download-artifact`).
  - Gera `SHA256SUMS.txt` com `sha256sum` de cada artefato.
  - Cria a GitHub Release (`actions/create-release` ou `gh release create`)
    com AppImage, deb, exe e checksums anexados.
  - O corpo da release vem da seção correspondente do `CHANGELOG.md`.
  - Padronizar nomes dos arquivos (ex.: `VaultBase-<versão>-x86_64.AppImage`,
    `vaultbase-<versão>-amd64.deb`, `VaultBase-<versão>-setup.exe`).

### Ações fixas por hash de commit completo

Todas as `uses:` fixas por hash de commit completo (40 chars) com o comentário
da versão ao lado. Documentar como atualizar no topo do workflow.

---

## C. Pacote AUR `vaultbase-bin` (`packaging/aur/vaultbase-bin/`)

### C.1. `PKGBUILD`

- Baixa o `.deb` da release publicada no GitHub.
- `noextract` do `.deb` + extração com `bsdtar`.
- Instala a licença em `/usr/share/licenses/$pkgname/`.
- Usa `sha256sum` real (preenchido por `update_pkgbuild.sh`).
- `depends` derivadas inspecionando o `.deb` construído:
  - `dpkg-deb -I` para dependências declaradas pelo Debian.
  - `ldd` do binário principal e do sidecar para bibliotecas compartilhadas.
  - Mapeamento para nomes de pacote do Arch (ex.: `gtk3` → `gtk3`,
    `libwebkit2gtk` → `webkit2gtk`, etc.).
  - Listar opcionais em `optdepends`.
- Confirmar onde o Tauri instala o binário principal, o sidecar
  (`vaultbase-backend`), o `.desktop` e os ícones.

### C.2. `scripts/update_pkgbuild.sh <versão>`

- Lê o `SHA256SUMS.txt` da release publicada.
- Atualiza `pkgver`, `pkgrel=1` e o `sha256sum` no `PKGBUILD`.
- Regenera `.SRCINFO` com `makepkg --printsrcinfo`.
- **NÃO** colocar chave SSH do AUR no CI. O push para o AUR é manual.

### C.3. `packaging/aur/README.md`

Passo a passo de publicação e de atualização.

---

## D. Teste do pacote num container Arch (`arch-package-test`)

- `needs: publish`, também com `workflow_dispatch` recebendo a tag.
- Container `archlinux:latest`.
- Instalar `base-devel`, `namcap`, `git`.
- Criar usuário comum (`makepkg` não roda como root).
- `makepkg -s --noconfirm` contra a release publicada.
- `namcap` no `PKGBUILD` e no pacote `.pkg.tar.zst`.
- `pacman -U` para instalar.
- Verificações:
  - Nenhum "not found" em `ldd` do binário principal e do sidecar.
  - Arquivos instalados nos caminhos esperados.
  - Sidecar inicia com env de teste (`VAULT_PATH`, `DB_PATH`, `PORT`,
    `API_TOKEN`) e `/health` responde 200 com token e 401 sem.
  - Teste de escrita básica numa vault temporária.
  - Tentar abrir o app sob `xvfb-run` por ~10 s sem crash; se instável no
    container, tratar como etapa opcional (`continue-on-error`) e documentar.

---

## E. Licença

- **NÃO escolher a licença.** Criar `docs/LICENSE_DECISION.md` comparando
  MIT, Apache-2.0, GPL-3.0, AGPL-3.0 e "proprietária", com consequências
  práticas e a lista de licenças das dependências (`pip-licenses` e
  `license-checker`, ou equivalente) apontando conflitos.
- Deixar `LICENSE` e o campo `license` do `PKGBUILD` com marcador claro
  `CHANGEME` que o CI avise (warning) enquanto existir.

---

## F. Documentação

### F.1. `README.md`

Seção "Instalação" com:

- Arch (AUR via `yay`/`paru`).
- AppImage (precisa de `fuse2`/`libfuse2`).
- `.deb` (Debian/Ubuntu).
- Windows (aviso do SmartScreen porque o instalador não é assinado).

### F.2. `docs/RELEASE.md`

Fluxo completo:

1. `bump_version.py <x.y.z>` → atualiza todos os arquivos de versão.
2. Atualizar `CHANGELOG.md` com a seção da versão.
3. Commit + tag `v<x.y.z>`.
4. CI roda `check_versions.py`, testes, builds, publish (GitHub Release com
   checksums).
5. `update_pkgbuild.sh <versão>` → atualiza PKGBUILD + .SRCINFO.
6. Push manual para o AUR.
7. Checklist de teste manual do instalador em máquina limpa.
8. Como reverter (apagar tag e release, corrigir e republicar; como tratar o
   AUR).

---

## Passos e commits

Cada passo termina com validação local e um commit Conventional Commits em
português.

1. **docs** — `docs/PLAN_RELEASE.md` (este plano) + atualizar escopo nos
   `AGENTs.md` e `frontend/AGENTS.md`. Commit: `docs: planeja fluxo de
   releases e distribuição`.
2. **A: versão única** — `scripts/bump_version.py`,
   `scripts/check_versions.py`, `app/__version__.py`, `CHANGELOG.md`.
   Commit: `scripts: adiciona bump_version e check_versions para versão única`.
3. **B: release.yml** — job `publish` em tags, `SHA256SUMS.txt`, GitHub Release,
   todas as actions fixas por hash. Commit: `ci: adiciona job publish no
   release.yml`.
4. **C: pacote AUR** — `packaging/aur/vaultbase-bin/PKGBUILD`,
   `scripts/update_pkgbuild.sh`, `packaging/aur/README.md`.
   Commit: `packaging: adiciona PKGBUILD do AUR vaultbase-bin`.
5. **D: teste container Arch** — job `arch-package-test` no release.yml.
   Commit: `ci: adiciona arch-package-test no release.yml`.
6. **E: licença** — `docs/LICENSE_DECISION.md`, marcador `CHANGEME` no LICENSE
   e PKGBUILD, warning no CI.
   Commit: `docs: adiciona LICENSE_DECISION.md e marcador CHANGEME`.
7. **F: documentação** — `README.md` seção Instalação, `docs/RELEASE.md`
   atualizado com fluxo completo.
   Commit: `docs: atualiza README e RELEASE.md com fluxo de release`.

---

## Dúvidas reais

1. **`Cargo.lock` na bump_version:** o `cargo update -p vaultbase --version`
   funciona de forma determinística para editar o `Cargo.lock`, ou é melhor
   editar diretamente o arquivo? Preferência: edição direta com regex simples
   para evitar comportamento não determinístico do cargo.
2. **`app/__version__.py` exposto pelo FastAPI:** criar endpoint `GET /version`
   ou expor via header? Preferência: endpoint `GET /version` simples, sem
   autenticação (espelho de `/health`).
3. **Nome dos artefatos no release.yml:** padronizar como
   `VaultBase-<versão>-x86_64.AppImage`, `vaultbase-<versão>-amd64.deb`,
   `VaultBase-<versão>-setup.exe`. O Tauri gera nomes próprios; renomear após
   o build ou aceitar os nomes do Tauri?
4. **AUR `depends`:** mapear `ldd` + `dpkg-deb -I` para nomes do Arch é
   frágil (ex.: `libssl3` → `openssl`). Quais dependências são obrigatórias vs
   opcionais? Preferência: listar as óbvias (gtk3, webkit2gtk, openssl,
   libsecret) e colocar o restante em `optdepends`.
5. **Teste gráfico (xvfb-run) no container Arch:** provavelmente instável sem
   drivers de vídeo. Manter como `continue-on-error` e documentar, ou remover
   completamente? Preferência: manter como opcional.
6. **Publicação no AUR:** o `update_pkgbuild.sh` gera os arquivos, mas o push
   para `aur.archlinux.org` é manual (sem chave SSH no CI). Confirmar que o
   mantenedor fará esse push.
7. **Licença CHANGEME:** o CI deve falhar (error) ou apenas warning enquanto o
   marcador existir? Preferência: warning no CI (não bloquear release), mas
   deixar claro que não deve ser ignorado indefinidamente.

---

## Limitações de ambiente

- Não há máquina Windows local; testes específicos do Windows rodam no CI
  (`windows-latest`).
- Não há chave SSH do AUR; a publicação no AUR é manual pelo mantenedor.
- O teste gráfico no container Arch (`xvfb-run`) pode ser instável; tratar como
  opcional.

---

## Definição de pronto

- [ ] `scripts/bump_version.py` e `scripts/check_versions.py` rodam localmente
      e são válidos.
- [ ] `pytest` passa em Linux e Windows (CI).
- [ ] `npm run lint`, `npm run test`, `npm run build` passam em Linux e Windows
      (CI).
- [ ] `cargo check` passa (CI).
- [ ] `release.yml` tem job `publish` em tags com `SHA256SUMS.txt` e GitHub
      Release.
- [ ] `packaging/aur/vaultbase-bin/PKGBUILD` constrói o `.pkg.tar.zst` a partir
      do `.deb`.
- [ ] `scripts/update_pkgbuild.sh` atualiza `pkgver`, `pkgrel`, `sha256sum` e
      `.SRCINFO`.
- [ ] Job `arch-package-test` roda no container Arch (opcional: teste gráfico).
- [ ] `docs/LICENSE_DECISION.md` escrito; `LICENSE` e `license` do PKGBUILD
      com `CHANGEME`.
- [ ] `README.md` e `docs/RELEASE.md` atualizados com fluxo completo.
- [ ] Qualquer limitação de ambiente (sem Windows local, sem chave AUR) declarada.
