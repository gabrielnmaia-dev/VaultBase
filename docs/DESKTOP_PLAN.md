# Plano — aplicativo desktop VaultBase (Tauri 2 + sidecar)

Status: **aprovado; implementação em andamento**. As dúvidas da seção 4 foram
resolvidas com os padrões propostos: manter `AGENTs.md`, usar
`VAULTBASE_DEV_API` no dev com Docker, começar por PyInstaller onefile, criar
`.venv` local, pedir antes de instalar pacotes do sistema, manter a regra dos
14 dias e usar `Ctrl/Cmd+Shift+O` para abrir outra vault.

Este plano amplia o escopo do repositório: além do front web em `frontend/`,
passam a ser permitidos os ajustes pequenos no backend descritos aqui, o código
do Tauri em `frontend/src-tauri/`, o empacotador do backend em
`scripts/build_sidecar.sh` e a documentação do desktop. O objetivo é uma janela
nativa local (Linux e macOS), sem navegador e sem Docker para o usuário final.

## 1. Estado atual observado

- Backend FastAPI + SQLite em `app/`, com testes em `tests/`, watcher watchdog e
  índice descartável. Não há autenticação, `TrustedHostMiddleware` nem entry
  point de sidecar.
- Front React/Vite em `frontend/`, com cliente `fetch` central em
  `src/api/client.ts`, proxy `/api` do Vite e fila de requisições por aba
  (mitigação do bug SQLite registrado em `frontend/docs/BACKEND_GAPS.md` #7).
- O `index.html` do front tem um `<script>` inline para aplicar o tema antes do
  primeiro paint; isso conflita com uma CSP estrita (`script-src 'self'`) e
  precisará ser externalizado ou autorizado por hash.
- O arquivo de instruções da raiz neste checkout chama-se **`AGENTs.md`**
  (diferença de maiúscula/minúscula em relação a `AGENTS.md`), e
  `frontend/AGENTS.md` existe.
- Ambiente atual de desenvolvimento: Arch Linux x86_64, Rust 1.100.1, Node
  26.15.0, npm 12.2.3, Python 3.14.10. `webkit2gtk-4.1` 2.54.5, GTK 3.24.52 e
  librsvg 2.63.4 instalados; `pyinstaller`, `patchelf`, `appimagetool` e
  `dpkg-deb` **não** estão instalados. As dependências Python do projeto não
  estão instaladas no Python do host (existe Docker, mas os testes de sidecar e
  o PyInstaller rodam fora dele).
- A vault de exemplo continua tendo apenas `vault/ideia.md`.

## 2. Arquitetura alvo

```text
Tauri (Rust)
  ├─ comando start_backend(vault_path)
  │    ├─ valida a pasta da vault
  │    ├─ gera token aleatório de 32 bytes (hex)
  │    ├─ escolhe porta livre em 127.0.0.1
  │    ├─ calcula DB_PATH em app_data_dir/indexes/<hash-da-vault>.db
  │    └─ inicia sidecar (PyInstaller) com VAULT_PATH, DB_PATH, PORT, API_TOKEN
  │         └─ polling de /health com Authorization: Bearer <token>
  ├─ comando stop_backend() -> SIGTERM/SIGINT e espera encerrar; fallback kill
  ├─ eventos: backend-exited (morte inesperada) e open-vault-requested (menu)
  └─ logs: app_log_dir/backend.log (sem conteúdo de notas)

Webview (React)
  ├─ fora do Tauri: fetch normal em /api via proxy do Vite (modo navegador)
  ├─ no Tauri normal: invoke start_backend e fetch do plugin HTTP para
  │    http://127.0.0.1:<porta>/... com Authorization: Bearer <token>
  └─ no Tauri dev com VAULTBASE_DEV_API: não inicia sidecar; usa direto o
       backend do Docker (ex.: http://127.0.0.1:8000), sem token

Backend (sidecar)
  ├─ FastAPI/Uvicorn em 127.0.0.1:<porta>
  ├─ TrustedHostMiddleware: só 127.0.0.1 e localhost
  ├─ middleware de token em todas as rotas quando API_TOKEN está definido
  └─ SQLite por vault + watcher nativo (Observer) fora do Docker
```

Não haverá CORS. O plugin HTTP do Tauri faz as requisições nativas; no modo
navegador continua o proxy do Vite.

## 3. Passos de implementação

Cada passo termina com testes/linters verdes e um commit em Conventional
Commits, em português. O primeiro commit atualiza as regras do repositório.

### Passo 1 — Regras do repositório e plano

Arquivos:

- `AGENTs.md` (raiz): ampliar o escopo para permitir as mudanças pequenas no
  backend (token, `TrustedHostMiddleware`, `app/sidecar.py`, testes e
  empacotamento) e o app Tauri; manter as regras de segurança, local-first e
  sem CORS.
- `frontend/AGENTS.md`: documentar `src-tauri/`, o cliente com token/plugin HTTP,
  a detecção navegador × Tauri, o modo `VAULTBASE_DEV_API` e as decisões de CSP.
- `docs/DESKTOP_PLAN.md`: este plano, já aprovado quando o commit for feito.

Verificação: revisão do diff; nenhum código de produção alterado ainda.

Commit sugerido: `docs: amplia escopo para o app desktop com Tauri e sidecar`.

### Passo 2 — Segurança do backend: token e hosts confiáveis

Arquivos:

- `app/config.py`: ler `API_TOKEN` do ambiente (e `PORT` se necessário).
- `app/main.py` / `app/api` (ou módulo de segurança pequeno em `app/`):
  - se `API_TOKEN` estiver definido, exigir em **todas** as rotas
    `Authorization: Bearer <token>`, comparando com
    `secrets.compare_digest`, retornando `401` genérico (sem dica de token
    ausente/errado e sem vazar o valor);
  - se `API_TOKEN` não estiver definido, manter autenticação desligada e
    registrar um aviso em log (modo dev/Docker);
  - adicionar `TrustedHostMiddleware` aceitando apenas `127.0.0.1` e
    `localhost`.
- `tests/`: atualizar `TestClient` existentes para host `127.0.0.1`; novos
  testes para token ausente, token errado, token correto (incluindo `/health` e
  outras rotas), host inválido e aviso quando o token não é configurado.
- Não adicionar CORS.

Verificação: `pytest` e `ruff check .` (em `.venv` local, já que os testes não
usam Docker).

Commit sugerido: `feat(api): adiciona token opcional e restringe hosts da API`.

### Passo 3 — Entry point do sidecar e desligamento limpo

Arquivos:

- `app/sidecar.py`: lê `VAULT_PATH`, `DB_PATH`, `PORT` e `API_TOKEN` do
  ambiente, cria o app com watcher nativo (`watcher_polling=False`) e sobe o
  Uvicorn programaticamente em `127.0.0.1:<port>`; validações de ambiente com
  erro claro (sem logar token).
- Desligamento: usar o shutdown gracioso do Uvicorn para `SIGTERM`/`SIGINT`,
  garantindo que o lifespan pare o observer e feche as conexões; registrar
  aviso se `API_TOKEN` não vier definido.
- Watcher: garantir que fora do Docker o observer seja o `Observer` nativo (não
  `PollingObserver`), mantendo o comportamento Docker atual.
- Testes em `tests/test_sidecar.py`: processo sidecar real com `tmp_path`,
  porta livre, token; `/health` responde 401 sem token, 401 com token errado e
  200 com token correto; host inválido; `SIGTERM` encerra em tempo limitado com
  código limpo; `SIGINT` idem; observer nativo em `make_observer(False)`.
- `requirements-dev.txt`: adicionar `pyinstaller` em versão exata com data de
  publicação anterior a 2026-12-03 (verificar antes de fixar).

Verificação: `pytest` e `ruff check .`; teste de processo sem Docker.

Commit sugerido: `feat(backend): adiciona sidecar com encerramento limpo e token`.

### Passo 4 — Empacotamento do sidecar com PyInstaller

Arquivos:

- `scripts/build_sidecar.sh`:
  - descobre o target triple em `rustc -vV` (`host: ...`);
  - gera `frontend/src-tauri/binaries/vaultbase-backend-<target-triple>`;
  - PyInstaller (uma opção: `--onefile`; ver dúvidas) com os hidden imports
    necessários de `uvicorn` (loops/protocolos/lifespan/logging) e `watchdog`
    (`inotify` no Linux, `fsevents` no macOS, conforme a plataforma);
  - falha com mensagem clara se `rustc`, `pyinstaller` ou dependências não
    estiverem disponíveis; documenta que não há cross-compile (Linux no Linux,
    macOS no macOS).
- Ajustar `.gitignore` (frontend/raiz, conforme necessário) para não commitar
  `src-tauri/target`, binários gerados e artefatos de build.
- Validar o binário isolado: subir com env (`VAULT_PATH`, `DB_PATH`, `PORT`,
  `API_TOKEN`), fazer `curl /health` sem token (401) e com token (200), enviar
  `SIGTERM` e conferir que o processo encerrou e a porta liberou. Registrar
  tempo de abertura observado.
- Atualizar `docs/DECISIONS.md` (raiz) com onefile × onedir, tempo de abertura e
  implicações de processo do bootloader.

Verificação: script executável; validação isolada do binário; `pytest`/ruff.

Commit sugerido: `build(desktop): empacota backend como sidecar com PyInstaller`.

### Passo 5 — Estrutura Tauri 2, janela, ícones, permissões e CSP

Arquivos em `frontend/src-tauri/` e `frontend/package.json`:

- `Cargo.toml`/`Cargo.lock` com `tauri`, `tauri-build` e plugins `shell`,
  `dialog`, `http`, `store` em versões exatas, conferindo publicação antes de
  2026-12-03; `frontend/package.json`/lock com `@tauri-apps/cli`,
  `@tauri-apps/api` e os plugins JS correspondentes também pinados.
- `tauri.conf.json`:
  - identificador `dev.vaultbase.app`, título `VaultBase`;
  - janela com mínimo 900×600, tamanho/posição inicial e persistência via
    plugin-store (`window-state.json`), sem plugin extra de window-state;
  - `devUrl` do Vite, `beforeDevCommand` para `npm run dev`, `frontendDist`
    `../dist` e `beforeBuildCommand` para o build do front;
  - `externalBin` apontando para `binaries/vaultbase-backend`;
  - CSP restrita de produção (`default-src 'self'; script-src 'self'; ...`),
    sem recursos remotos; CSP de dev separada para permitir o Vite/HMR;
  - DevTools desabilitado no build de release.
- `capabilities/default.json` mínimo: executar apenas o sidecar declarado,
  abrir diálogo de pasta, HTTP somente para `http://127.0.0.1:*/*` e usar o
  store necessário. Sem permissões amplas de shell/fs.
- Gerar ícones placeholder com `tauri icon` a partir de um ícone-fonte local e
  commitar o conjunto gerado em `src-tauri/icons/`.
- Front: externalizar o script inline de tema de `index.html` para um arquivo
  local síncrono (ex.: `public/theme-init.js`) ou usar hash na CSP, preservando
  o comportamento sem flash e mantendo `script-src 'self'`.

Verificação: `cargo check` em `frontend/src-tauri/`, `npm run lint`,
`npm run test`, `npm run build`.

Commit sugerido: `feat(desktop): configura casca Tauri, janela, permissões e CSP`.

### Passo 6 — Comandos Rust do ciclo de vida do sidecar

Arquivos principais: `frontend/src-tauri/src/lib.rs` (e `main.rs`), módulos
pequenos se necessário.

- Estado gerenciado com processo do sidecar, token, porta, vault atual e flag
  de parada intencional (mutex).
- `start_backend(vault_path)`:
  - valida pasta existente/legível e retorna erro claro para pasta inexistente
    ou sem permissão;
  - gera token com CSPRNG do SO (32 bytes em hex); escolhe porta livre em
    `127.0.0.1`; calcula `DB_PATH` em `app_data_dir()/indexes/<hash>.db` com
    hash estável do caminho canônico da vault;
  - envia env ao sidecar via plugin shell, registra stdout/stderr em
    `app_log_dir()/backend.log` (sem conteúdo de notas, access log do Uvicorn
    desligado ou sem corpo);
  - faz polling de `/health` com o token em `127.0.0.1`, timeout total de ~20 s,
    e devolve `{ base_url, token }`; lida com porta ocupada/falha de subida;
  - encerra qualquer sidecar anterior antes de iniciar outro.
- `stop_backend()`: envia `SIGTERM` (Unix) e espera o processo sair; fallback
  para kill; idempotente.
- Encerramento: parar o sidecar ao fechar a última janela e em
  `RunEvent::Exit`/eventos equivalentes; validar com `pgrep` que não sobram
  processos.
- Morte inesperada: task lendo eventos do shell detecta término (ignorando
  parada intencional) e emite evento para o front (ex.: `backend-exited`).
- Menu nativo com "Abrir outra vault…" e atalho (proposta:
  `Ctrl/Cmd+Shift+O`), emitindo evento para o front abrir o diálogo.
- Logs e tratamento de erros sem registrar token nem corpo de notas.

Verificação: `cargo check`; testes de unidade Rust para hash/token/validação se
couberem; validação do comando com o binário real (quando o ambiente permitir
abrir janela, ou teste direto dos comandos/processo).

Commit sugerido: `feat(desktop): gerencia sidecar, token, logs e encerramento`.

### Passo 7 — Cliente do front: modo navegador × Tauri e token

Arquivos em `frontend/src/api/` e testes:

- Módulo de runtime/teste puro para detectar Tauri (`__TAURI_INTERNALS__`) e
  escolher modo:
  - navegador: `/api` relativo + `fetch` normal (mantém `VITE_API_BASE`);
  - Tauri normal: `base_url` e `token` fornecidos pelo `start_backend`;
  - Tauri dev com `VAULTBASE_DEV_API`: URL direta do backend Docker, sem
    token, sem iniciar sidecar (constante de dev via Vite `define`, ignorada no
    build de produção).
- `client.ts`: transporte injetável/selecionado pelo runtime; no Tauri usa
  `fetch` do `@tauri-apps/plugin-http` e envia
  `Authorization: Bearer <token>` em todas as requisições; no navegador não
  envia token; mantém fila de requisições e tratamento de erros atuais,
  ajustando mensagens para o contexto desktop (ex.: backend local indisponível
  e 401).
- Testes Vitest: escolha de modo (navegador, Tauri normal, Tauri dev com
  `VAULTBASE_DEV_API`), montagem de `base_url`, presença/ausência do header
  Authorization, e compatibilidade com os testes atuais do cliente.

Verificação: `npm run lint`, `npm run test`, `npm run build`.

Commit sugerido: `feat(api): suporta runtime Tauri com token e modo dev`.

### Passo 8 — Bootstrap desktop, troca de vault e estados de erro

Arquivos em `frontend/src/app/` e `frontend/src/features/desktop/` (ou nome
equivalente):

- Detecta o runtime e, fora do Tauri, mantém o app atual sem mudanças de UX.
- No Tauri:
  - lê a última vault no plugin-store; se existir, chama `start_backend` e
    mostra "Iniciando…" enquanto aguarda;
  - primeira execução: tela de boas-vindas com "Escolher vault" usando o
    diálogo nativo de pasta;
  - erro de pasta inexistente/sem permissão, erro de subida do sidecar e erro
    de health: tela com mensagem clara e ações (tentar novamente/escolher
    outra pasta);
  - ao escolher/usar uma vault nova: para o backend atual, limpa o cache do
    TanStack Query, inicia o novo backend, atualiza o runtime e reseta a rota
    para evitar dados da vault anterior;
  - salva a última vault escolhida com sucesso no plugin-store;
  - escuta `backend-exited`: mostra erro com botão "Reiniciar" (reinicia com a
    mesma vault, novo token/porta) e opção de trocar de vault;
  - escuta o evento do menu/atalho "Abrir outra vault…" e executa o mesmo
    fluxo;
  - lembra tamanho/posição da janela (lado Rust/store) e restaura ao abrir.
- Testes Vitest com mocks das APIs Tauri para estados de boas-vindas,
  carregamento, erro, troca de vault e reinício, além dos testes de modo/cliente
  do passo 7.

Verificação: `npm run lint`, `npm run test`, `npm run build`.

Commit sugerido: `feat(desktop): adiciona boas-vindas, troca de vault e recuperação`.

### Passo 9 — Documentação e validação final

Arquivos:

- `docs/DESKTOP.md`: diagrama Mermaid da arquitetura, fluxo de inicialização e
  encerramento, pré-requisitos por sistema (Arch/CachyOS, Debian/Ubuntu, macOS),
  desenvolvimento com Docker × sidecar, geração de pacotes (AppImage/deb no
  Linux; `.app`/`.dmg` no macOS), logs e diagnóstico.
- `docs/DESKTOP_SMOKE_TEST.md`: roteiro manual completo para o dono executar
  (abrir app, escolher vault, listar, buscar, grafo, editar `.md` por fora e
  ver refletir, fechar e conferir `pgrep`, reabrir e conferir última vault,
  vault inexistente, matar sidecar à mão e ver erro/reinício).
- `docs/DECISIONS.md` (raiz) e `frontend/docs/DECISIONS.md`: decisões novas
  (sidecar onefile × onedir e tempo de abertura, porta dinâmica, token,
  plugin HTTP × CORS, DB por vault, modo dev, CSP/tema, persistência de janela,
  o que reavaliar).
- `frontend/README.md`: comandos desktop (`npm run tauri dev` com
  `VAULTBASE_DEV_API`, `npm run tauri build`, build do sidecar).
- `docs/PLAN.md` / `frontend/docs/PLAN.md` (ou seção no plano do desktop):
  registrar execução e resultados, se o dono quiser manter o histórico.

Verificação final (tudo fora do Docker quando aplicável):

- `pytest` e `ruff check .` (backend, ambiente local);
- `npm run lint`, `npm run test`, `npm run build` (frontend);
- `cargo check` (Tauri);
- `npm run tauri build` (gerar pacote; relatar ferramentas ausentes ou
  limitações do ambiente);
- validação do binário sidecar e, se houver display/ambiente viável, smoke
  manual do app; se não for possível abrir janela ou interagir com a UI, dizer
  isso explicitamente e não afirmar que a interface foi testada.

Commits sugeridos: um para os documentos do desktop e outro para
decisões/README/ajustes finais, se fizer sentido separar.

## 4. Dúvidas reais antes de codar

1. **Nome do arquivo raiz:** o arquivo existente é `AGENTs.md` (com `s`
   minúsculo), não `AGENTS.md`. Prefiro atualizá-lo no lugar para evitar
   renomeação só de caixa (problemática em macOS com FS case-insensitive).
   Confirma manter `AGENTs.md` ou renomear para `AGENTS.md`?
2. **Dev com Docker:** o fluxo `docker compose up` + `npm run tauri dev` só
   evita o sidecar se `VAULTBASE_DEV_API=http://127.0.0.1:8000` estiver no
   ambiente. Posso documentar/executar assim
   (`VAULTBASE_DEV_API=http://127.0.0.1:8000 npm run tauri dev`) e,
   opcionalmente, adicionar um script `npm run tauri:dev:docker` como atalho?
   Não quero fazer o comando sem env pular o sidecar silenciosamente, porque
   isso contraria o modo desktop normal.
3. **PyInstaller onefile × onedir:** proponho começar com `--onefile` (um único
   binário, mais simples para o `externalBin` do Tauri), aceitando possível
   custo de extração/abertura e validando com `pgrep` se o bootloader deixa
   processo filho órfão ao receber `SIGTERM`. Se o tempo de abertura ou o
   encerramento não forem satisfatórios, migro para `onedir` (mais arquivos e
   ajuste no empacotamento). Aprova começar por onefile com esse critério de
   fallback?
4. **Ferramentas ausentes no Arch deste ambiente:** não há `pyinstaller`,
   `patchelf`, `appimagetool` nem `dpkg-deb`, e as dependências Python não
   estão no host. Posso criar um `.venv` ignorado e instalar
   `requirements-dev.txt` (com PyInstaller fixado) para rodar `pytest`/ruff e
   gerar o binário? Se o `tauri build` exigir `patchelf`/`dpkg-deb`/etc. do
   sistema, posso instalar via `pacman` ou prefiro que eu pare e relate antes
   de mexer em pacotes do sistema?
5. **Regra dos 14 dias para Tauri:** vou fixar npm e crates em versões
   publicadas até 2026-12-03 (14 dias antes de hoje). Se a combinação
   compatível de `tauri`/plugins só existir em versão publicada depois dessa
   data, o que priorizo: manter a regra dos 14 dias (mesmo que precise de uma
   combinação ligeiramente mais antiga) ou usar a versão compatível mais
   recente e registrar a exceção? Minha preferência é manter a regra dos 14
   dias e registrar qualquer conflito antes de seguir.
6. **Atalho do menu "Abrir outra vault…":** proponho
   `Ctrl/Cmd+Shift+O` no menu nativo. Alguma preferência diferente?
