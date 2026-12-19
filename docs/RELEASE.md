# RELEASE — Gerando instaladores do VaultBase

Guia para gerar os instaladores nativos do VaultBase:

- **Linux:** AppImage e `.deb`
- **Windows:** instalador `.exe` (NSIS)
- **macOS:** mantido como está (sem alteração, sem assinatura, sem notarização)

Ficam **fora de escopo**: assinatura de código, auto-update e suporte a macOS.

---

## 1. Como gerar localmente

### Pré-requisitos comuns

| Ferramenta | Finalidade |
|---|---|
| Rust (estável) | Compila a casca Tauri e descobre o target triple |
| Python 3.12 + pip | Executa o backend e o `scripts/build_sidecar.py` |
| PyInstaller | Empacota o sidecar backend (`requirements-dev.txt`) |
| Node 26 + npm | Compila o front React e o CLI do Tauri |
| `npm ci` (frontend) | Instala com versões exatas do `package-lock.json` |

No repositório, rode uma vez:

```bash
# Backend (raiz)
python -m pip install --upgrade pip
pip install -r requirements.txt -r requirements-dev.txt

# Frontend
npm ci --prefix frontend
npm run build --prefix frontend
```

### Linux — AppImage e `.deb`

```bash
# 1. Gera o sidecar backend (PyInstaller)
python scripts/build_sidecar.py
# -> frontend/src-tauri/binaries/vaultbase-backend-x86_64-unknown-linux-gnu

# 2. Instala ferramentas de empacotamento (Linux)
#    Escolha Debian/Ubuntu ou Arch Linux:
if command -v pacman >/dev/null 2>&1; then
  # Arch Linux
  sudo pacman -Syu --noconfirm fuse2 dpkg wget base-devel
  wget -q https://github.com/AppImage/AppImageKit/releases/download/continuous/appimagetool-x86_64.AppImage \
    -O /usr/local/bin/appimagetool
  chmod +x /usr/local/bin/appimagetool
else
  # Debian/Ubuntu
  sudo apt-get update -y
  sudo apt-get install -y --no-install-recommends fuse2 libfuse2 dpkg-deb wget
  wget -q https://github.com/AppImage/AppImageKit/releases/download/continuous/appimagetool-x86_64.AppImage \
    -O /usr/local/bin/appimagetool
  chmod +x /usr/local/bin/appimagetool
fi

# 3. Gera os pacotes (escolha appimage ou deb, ou ambos)
cd frontend
npx tauri build --target appimage   # -> .AppImage
npx tauri build --target deb        # -> .deb
cd ..
```

Os artefatos ficam em `frontend/src-tauri/target/release/bundle/`.

> **AppImage no Linux requer FUSE 2.** Se o sistema só tiver FUSE 3, o
> AppImage não monta. Instale `fuse2`/`libfuse2` ou use o `.deb` como
> alternativa. Isso é uma limitação do formato AppImage, não do VaultBase.

### Windows — instalador NSIS (`.exe`)

Este passo **não pode ser validado neste ambiente de desenvolvimento**
(Linux). Execute numa máquina Windows ou no CI (`windows-latest`).

```powershell
# 1. Instale o NSIS (compilador de instaladores .exe)
choco install nsis -y

# 2. Gera o sidecar backend (PyInstaller no Windows)
python scripts/build_sidecar.py
# -> frontend/src-tauri/binaries/vaultbase-backend-<triple>.exe

# 3. Gera o instalador NSIS
cd frontend
npx tauri build --target nsis
cd ..
```

O instalador fica em
`frontend/src-tauri/target/release/bundle/nsis/VaultBase_<versão>.exe`.

> **SmartScreen no Windows:** como o instalador **não é assinado** (fora de
> escopo), o Windows pode exibir o aviso "Protegido pelo Windows" na primeira
> execução. Em teste manual, clique em "Mais informações" → "Executar assim
> mesmo". Não é um defeito do app; é o comportamento padrão do SmartScreen para
> executáveis não assinados.

---

## 2. Como disparar o CI

O workflow `.github/workflows/release.yml` roda automaticamente em:

1. **Push na branch `main`** — executa testes (Linux + Windows) e, se
   verdes, gera os artefatos (AppImage, deb, NSIS) e faz upload como
   artefatos do workflow.
2. **Criação de uma release (`release` types: [created])** — mesmo fluxo;
   indicado para marcar uma versão estável.

Os artefatos ficam disponíveis na aba "Artifacts" da execução do workflow
no GitHub Actions.

### Ações fixas por hash de commit

Todas as actions do workflow são fixadas por hash de commit (cadeia de
suprimentos) para evitar que uma tag mutável seja re-apontada para código
malicioso. Exemplo:

```yaml
uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262  # v4.4.0
```

Para atualizar uma action:

1. Consulte o commit SHA da tag desejada:
   `https://github.com/<owner>/<repo>/commits/<tag>`
2. Substitua `uses: owner/action@vX` por
   `uses: owner/action@<sha>  # vX`
3. Nunca use `main` ou `master` como ref de action.

Algumas actions ainda estão com `TODO: fixar por hash de commit` no
workflow — complete antes de usar o workflow em produção.

---

## 3. Checklist de teste manual do instalador

Execute **em uma máquina limpa** (ou VM), nunca na máquina de desenvolvimento.

### Instalação

- [ ] Baixa o instalador correto para o SO (`.AppImage`, `.deb`, `.exe`).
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

## 4. Limitações de ambiente

Este repositório é desenvolvido em **Linux**. Não há máquina Windows
disponível para validar localmente:

- Geração do instalador NSIS `.exe` (só no CI `windows-latest` ou Windows real).
- Encerramento da árvore de processos do sidecar no Windows (`tasklist` /
  `Get-Process`).
- Retry de `os.replace` quando o arquivo está aberto por outro processo no
  Windows.
- Normalização de caminhos com barra invertida no Windows (execução real).

Esses itens são validados no CI e devem ser confirmados numa máquina Windows
antes de cada release.
