# Plano — Instaladores do VaultBase (Linux AppImage/deb + Windows NSIS)

**Status:** rascunho — aguardando aprovação antes de implementar.

Este plano amplia o escopo do repositório para incluir a geração de
instaladores nativos do VaultBase:

- **Linux:** AppImage e `.deb` (via Tauri 2 + ferramentas do sistema).
- **Windows:** instalador `.exe` com NSIS.
- **macOS:** mantido como está (sem mudança, sem assinatura, sem notarização).

Ficam **fora de escopo**: assinatura de código, auto-update e suporte a macOS.
O Windows entra no escopo conforme atualizado nos `AGENTs.md` (raiz) e
`frontend/AGENTS.md`.

---

## 1. Motivo e escopo

O desktop Tauri 2 já está implementado para Linux e macOS, com o backend
Python empacotado como sidecar via PyInstaller. O usuário final precisa de
um instalador pronto para usar, sem instalar Python, Rust ou Node manualmente.

Este plano cobre:

1. Substituir `scripts/build_sidecar.sh` por `scripts/build_sidecar.py`
   (multiplatformo), que descubra o target triple com `rustc -vV`, rode o
   PyInstaller e grave
   `frontend/src-tauri/binaries/vaultbase-backend-<triple>[.exe]`.
2. Ajustar `tauri.conf.json` para targets por plataforma, ícones incluindo
   `.ico`, e NSIS com `installMode: currentUser`.
3. Ajustar o Rust (`backend.rs`) para encerrar o sidecar no Windows matando
   a árvore de processos, sem deixar órfãos.
4. Tornar a escrita atômica do backend (`app/core/vault.py`) tolerante ao
   Windows (retry curto com backoff quando `os.replace` falha por arquivo em
   uso), com testes que rodem em Linux e Windows.
5. Revisar normalização de caminhos (`as_posix`, barra invertida,
   maiúsculas/minúsculas) na resolução de links e em `core/vault.py`, com
   testes.
6. Criar `.github/workflows/release.yml` com matriz
   `ubuntu-22.04` (AppImage + deb) e `windows-latest` (NSIS), cache, upload
   de artefatos e job de testes (`pytest` + `vitest`) em Linux e Windows
   antes do build. Actions fixas por hash de commit.

   Arch Linux e outras distros são suportadas localmente (detecção de
   `pacman` vs `apt` no workflow), mas não existem como runner hospedado
   do GitHub Actions; para rodar no CI em Arch e necessario um runner
   auto-hospedado (self-hosted) com label `archlinux`.
7. Escrever `docs/RELEASE.md` com instruções de geração local, disparo do CI,
   requisitos (FUSE 2 para AppImage, SmartScreen no Windows) e checklist de
   teste manual do instalador.

---

## 2. Entregáveis detalhados

### 2.1. `scripts/build_sidecar.py` (substitui `build_sidecar.sh`)

**Responsabilidade:** gerar o binário do sidecar backend para a plataforma
atual, sem cross-compile (Linux no Linux, Windows no Windows, macOS no macOS).

**Comportamento:**

- Descobre o target triple com `rustc -vV` (linha `host:`).
- Valida presença de `rustc`, Python e PyInstaller; falha com mensagem clara
  se faltar algo.
- Roda PyInstaller com `--onefile` sobre `app/sidecar.py`, com os
  `--hidden-import` do `uvicorn` (loops, protocolos, lifespan, logging) e do
  `watchdog` (inotify no Linux, fsevents no macOS).
- No Windows, adiciona hidden imports relevantes do `watchdog`
  (`watchdog.observers.read_directory_changes` etc.) e gera `.exe`.
- Grava o resultado em
  `frontend/src-tauri/binaries/vaultbase-backend-<target-triple>[.exe]`.
- Mantém `build_sidecar.sh` apenas como wrapper fino que chama o `.py`
  (compatibilidade com quem ainda chama o script shell).

**Arquivos:**
- Criar: `scripts/build_sidecar.py`
- Alterar: `scripts/build_sidecar.sh` (wrapper fino delegando ao `.py`)
- Alterar: `.gitignore` (já ignora `binaries/vaultbase-backend-*`; confirmar
  que cobre `.exe`)

### 2.2. `tauri.conf.json`

**Mudanças:**

- `bundle.targets`: por plataforma —
  - Linux: `appimage`, `deb`
  - Windows: `nsis`
  - macOS: manter como está (sem alterar)
- `bundle.externalBin`: `["binaries/vaultbase-backend"]` (já existe;
  confirmar que o nome do binário Windows `.exe` é resolvido corretamente pelo
  Tauri — o Tauri espera o binário sem extensão no `externalBin` e adiciona
  `.exe` automaticamente no Windows; validar).
- `bundle.icon`: incluir `icons/icon.ico` (já existe na lista; confirmar).
- Adicionar `bundle.nsis` com `installMode: "currentUser"` (instala por
  usuário, sem exigir direitos de administrador).
- `bundle.macOS`: manter inalterado (sem assinatura, sem notarização).

**Arquivos:**
- Alterar: `frontend/src-tauri/tauri.conf.json`

### 2.3. Rust: encerramento do sidecar no Windows (sem órfãos)

**Problema:** no Windows, o PyInstaller onefile extrai o Python para um
diretório temporário e executa um processo filho. Enviar `SIGTERM` ao PID
direto pode não encerrar a árvore inteira, deixando órfãos (`python.exe`
do bootloader).

**Mudanças em `frontend/src-tauri/src/backend.rs`:**

- `stop_current()`: no Windows, em vez de `libc::kill(pid, SIGTERM)` (que não
  existe de forma direta no Windows), usar `TerminateProcess` ou `GenerateConsoleCtrlEvent`
  no grupo de processos, seguido de `kill` da árvore. Como o `tauri-plugin-shell`
  já roda com `set_process_group(true)` e `kill_on_drop(true)`, o `kill()` do
  `CommandChild` encerra o grupo.
- Adicionar helper `kill_process_tree(pid)` no Windows que enumera processos
  filhos via `CreateToolhelp32Snapshot`/`Process32First/Next` e encerra cada
  um antes do pai (ou confia no process group do `tauri-plugin-shell`,
  que já cobre isso — documentar a decisão).
- Manter o `PARENT_PID` e o `monitor_parent` no `sidecar.py` (já existentes)
  para o lado oposto: se o Tauri morrer, o sidecar se encerra.
- Documentar em `docs/DECISIONS.md` como validar: rodar o app no Windows,
  abrir uma vault, fechar a janela e conferir com `tasklist` / `Get-Process`
  que não sobra `vaultbase-backend.exe` nem `python.exe` órfão.

**Arquivos:**
- Alterar: `frontend/src-tauri/src/backend.rs`
- Alterar: `docs/DECISIONS.md` (decisão de encerramento no Windows)

### 2.4. Backend: escrita atômica tolerante ao Windows

**Problema:** no Windows, `os.replace(tmp, dest)` falha com `PermissionError`
se o arquivo de destino estiver aberto por outro processo (ex.: antivírus,
explorer, ou outro handle do próprio app). No Linux isso funciona porque
`replace` é um rename atômico no mesmo filesystem.

**Mudanças em `app/core/vault.py`:**

- `atomic_write_bytes()`: ao receber `OSError`/`PermissionError` do
  `os.replace`, tentar novamente até N vezes (p. ex. 5) com backoff curto
  (p. ex. 50 ms, 100 ms, 200 ms, 400 ms, 800 ms), somando menos de ~2 s.
- Se todas as tentativas falharem, levantar erro claro (`AtomicWriteError`)
  informando que o arquivo está em uso e o usuário deve fechá-lo.
- No `finally`, limpar o arquivo temporário se ainda existir.

**Testes:**

- `tests/test_vault.py`: adicionar teste de `atomic_write_text` com retry
  simulando falha temporária (mock `os.replace` para levantar `PermissionError`
  nas primeiras N chamadas e então sucesso), verificando que o conteúdo final
  está correto e não há `.tmp` sobrando.
- Teste de falha persistente: `os.replace` sempre levanta; espera-se
  `AtomicWriteError` após o número configurado de tentativas.
- Rodar em Linux e Windows (no CI). `skip` condicional apenas se o teste
  depender de comportamento específico do SO que não pode ser simulado (não é
  o caso aqui — tudo é mockável).

**Arquivos:**
- Alterar: `app/core/vault.py`
- Alterar: `tests/test_vault.py`

### 2.5. Normalização de caminhos (links + vault.py)

**Problema:** no Windows, caminhos usam barra invertida (`\`), são
case-insensitive e unidades (`C:`) mudam a semântica de `relative_to` e
`as_posix`. O core do VaultBase armazena caminhos com `/` (POSIX-style) no
banco e na API. Precisamos garantir que:

- `resolve_note_path`, `resolve_vbase_path`, `resolve_vault_folder` funcionem
  no Windows (barra invertida aceita, resolvida para `/` internamente).
- A resolução de links em `core/graph.py` (`_build_index`, `_resolve_target`)
  compare caminhos em minúsculas e use `/` como separador, independentemente
  do SO.
- `as_posix()` seja usado consistentemente ao converter `Path` para string
  antes de gravar no banco / retornar na API.

**Mudanças:**

- `app/core/vault.py`: aceitar barra invertida no `rel_path` (converter para
  `/` antes de validar partes). `Path` no Windows já trata `\` como separador,
  mas a validação de `".." in raw.parts` e partes ocultas deve funcionar com
  qualquer separador. Garantir que o retorno seja normalizado com `as_posix()`
  quando usado como string de caminho relativo.
- `app/core/graph.py`: `_build_index` já usa `path.lower().split("/")`; garantir
  que os caminhos vindos do banco estejam sempre com `/` (já são, pois o
  indexar grava com `as_posix()`). Revisar `indexer.py` para confirmar que
  `path` é gravado com `as_posix()`.
- Testes em `tests/test_vault.py` e `tests/test_graph.py` com caminhos
  mistos (`sub\aninhada.md` no Windows simulado via `tmp_path` com nomes que
  diferem só por caso), case-insensitive para stem e sufixo de path.

**Arquivos:**
- Alterar: `app/core/vault.py` (se necessário)
- Alterar: `app/core/graph.py` (se necessário)
- Alterar: `app/core/indexer.py` (confirmar `as_posix()` na gravação de `path`)
- Alterar: `tests/test_vault.py` e `tests/test_graph.py`

### 2.6. `.github/workflows/release.yml`

**Estrutura:**

- Job `test`:
  - Matriz: `ubuntu-22.04` e `windows-latest`.
  - Roda `pytest` (backend) e `vitest` (frontend) antes de qualquer build.
  - Cache: `pip` (requirements), `npm` (frontend), `cargo` (Rust/Tauri).
  - Actions fixas por hash de commit (ex.: `actions/checkout@v4` →
    `actions/checkout@a5ac4e51b9...`).
- Job `build` (depende de `test`):
  - Matriz: `ubuntu-22.04` (appimage, deb) e `windows-latest` (nsis).
  - No Windows: instalar NSIS (via `choco` ou ação da comunidade) e as
    ferramentas de build do Tauri para Windows.
  - No Linux: instalar `appimagetool`, `dpkg-deb`, `fuse2` (para AppImage).
  - Rodar `scripts/build_sidecar.py` antes do `tauri build`.
  - Upload de artefatos: `.AppImage`, `.deb`, `.exe`.
- Documentar no workflow (comentário) que as actions estão fixas por hash de
  commit para cadeia de suprimentos, e como atualizar.

**Arquivos:**
- Criar: `.github/workflows/release.yml`

### 2.7. `docs/RELEASE.md`

Conteúdo:

- Como gerar localmente em cada SO (Linux: AppImage + deb; Windows: NSIS).
- Pré-requisitos por SO (Rust, Python, PyInstaller, Node, NSIS, appimagetool,
  dpkg-deb, FUSE 2).
- Como disparar o CI (push na branch `main` ou tag; workflow `release.yml`).
- Requisitos: FUSE 2 para AppImage no Linux; SmartScreen no Windows (sem
  assinatura, o Windows pode mostrar aviso "Protegido pelo Windows" —
  documentar como contornar em teste manual).
- Checklist de teste manual do instalador (instalar, abrir, escolher vault,
  listar/buscar/editar, desinstalar, verificar que não sobram processos).

**Arquivos:**
- Criar: `docs/RELEASE.md`

---

## 3. Passos e commits

Cada passo termina com testes/linters verdes e um commit Conventional
Commits em português.

1. **docs** — `docs/PLAN_WINDOWS.md` (este plano) + atualizar escopo nos
   `AGENTs.md` e `frontend/AGENTS.md`. Commit: `docs: planeja instaladores
   Windows/Linux e amplia escopo`.
2. **build_sidecar.py** — substituir o `.sh` pelo `.py` multiplatformo +
   wrapper fino. Commit: `build(desktop): build_sidecar em Python
   multiplatformo`.
3. **tauri.conf.json** — targets por plataforma, ícones, NSIS currentUser.
   Commit: `build(desktop): targets AppImage/deb/NSIS no tauri.conf`.
4. **Rust: encerramento Windows** — `backend.rs` mata árvore de processos no
   Windows; documentar validação. Commit: `feat(desktop): encerra sidecar no
   Windows sem órfãos`.
5. **Backend: escrita atômica Windows** — `vault.py` retry com backoff +
   testes. Commit: `fix(backend): escrita atômica tolerante ao Windows`.
6. **Normalização de caminhos** — `vault.py`/`graph.py`/`indexer.py` +
   testes. Commit: `fix(core): normalização de caminhos multiplataforma`.
7. **CI: release.yml** — workflow com matriz, testes, cache, upload.
   Commit: `ci: adiciona release.yml para AppImage/deb/NSIS`.
8. **docs/RELEASE.md** — guia de geração local, CI, requisitos, checklist.
   Commit: `docs: adiciona RELEASE.md para instaladores`.

---

## 4. Limitações de ambiente

Este ambiente de desenvolvimento é **Linux (Arch)**. Não há máquina Windows
disponível, portanto:

- Não é possível validar a geração do instalador NSIS `.exe` localmente.
- Não é possível validar o encerramento da árvore de processos no Windows.
- Não é possível validar o comportamento de `os.replace` com arquivo em uso no
  Windows.
- Os testes de unidade (`pytest`, `vitest`) rodam em Linux; os testes
  específicos de Windows só rodarão no CI (`windows-latest`).

O que **só dá para validar numa máquina Windows**:

1. Geração do instalador NSIS `.exe` via `tauri build` no `windows-latest`.
2. Encerramento do sidecar no Windows sem órfãos (`tasklist` / `Get-Process`).
3. Retry de `atomic_write_bytes` quando o arquivo está aberto por outro
   processo no Windows.
4. Normalização de caminhos com barra invertida e case-insensitividade no
   Windows (execução real).
5. Comportamento do instalador (SmartScreen, `currentUser`, desinstalação).

Isso será declarado explicitamente nos PRs/commits; nada será afirmado como
testado no Windows sem execução real naquele SO.

---

## 5. Definição de pronto

- [ ] `pytest` passa em Linux e Windows (CI).
- [ ] `npm run lint`, `npm run test`, `npm run build` passam em Linux e
      Windows (CI).
- [ ] `cargo check` passa em Linux e Windows (CI).
- [ ] `scripts/build_sidecar.py` gera binário correto no SO atual.
- [ ] Workflow `release.yml` roda na matriz e publica artefatos
      (AppImage, deb, .exe).
- [ ] `docs/RELEASE.md` escrito e revisado.
- [ ] Qualquer limitação de ambiente (sem Windows local) declarada, sem
      afirmar teste de Windows não feito.
