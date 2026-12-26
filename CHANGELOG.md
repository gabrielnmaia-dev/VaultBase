# Changelog do VaultBase

Todas as mudanças notaveis neste projeto serao documentadas neste arquivo.

O formato e baseado no [Keep a Changelog](https://keepachangelog.com/pt-BR/1.0.0/),
e este projeto segue o [Versionamento Semantico](https://semver.org/lang/pt-BR/).

## [Unreleased]

## [0.2.2] - 2026-12-26

### Adicionado
- Botao direto 'Abrir grafo' na barra de navegacao para acessar o grafo global sem passar pelo menu de abas
- Atalhos visiveis na barra lateral para o grafo global e para o grafo local da nota ativa
- Publicacao automatica de releases no GitHub a cada push na `main` (cria/atualiza a tag `v<versao>` e a release com artefatos e checksums; tags `v*` e `workflow_dispatch` continuam suportados)

### Corrigido
- Barra lateral colapsada nao zera mais a coluna do layout nem esconde o conteudo principal; a sidebar recolhe para uma faixa estreita com botao acessivel de expandir
- Erro de tipo no CreateNoteDialog (`folder` podia enviar `null` onde a API espera `string | undefined`)
- Configuracao do vitest estava coletando testes do `node_modules/zod`; agora escaneia apenas `src/**`
- API do `notes.py` e `yaml_rt.py` estavam incompatíveis com os testes de servico e round-trip YAML; assinaturas ajustadas e funcao `update_note_content` adicionada
- `.SRCINFO` do PKGBUILD do AUR estava defasado em relacao ao `PKGBUILD` (versao 0.2.1 vs 0.2.2), fazendo o `aur-lint` falhar

## [0.2.1] - 2026-12-19

### Corrigido
- Watcher ignorava eventos de delecao transitorios do Windows gerados por
  `os.replace`, que podiam remover a nota do indice logo apos uma edicao; agora
  o caminho e reindexado se o arquivo ainda existir
- Teste de regressao cobrindo o evento de delecao obsoleto no watcher
- Documentacao alinhada ao schema SQLite v4 (`content_hash`)

## [0.2.0] - 2026-12-19

### Adicionado
- Criacao de notas pela API (`POST /notes`) com validacao de caminho, corpo
  literal, protecao contra sobrescrita (`409`) e reindexacao imediata
- Edicao completa de notas (`PUT /notes/{path}`) para titulo, corpo, tags e
  propriedades (`set`/`unset`), com `If-Match` (`428`/`412`), round-trip YAML,
  escrita atomica e novo `ETag`
- Editor de nota na UI com blocos de conteudo/propriedades, toolbar de Markdown,
  atalho `Ctrl/Cmd+S`, descarte com confirmacao e tratamento de conflito `412`
- Dialogo de criacao de nota com pasta, tags, corpo e preview do caminho
- Home com notas recentes, navegacao clara e acoes de criacao visiveis
- Reformulacao de UI/UX baseada nas heuristicas de Nielsen
- Logotipo/icones do projeto no Tauri, favicon e `BrandLogo` tema-aware
- Testes de API/servico/round-trip e de edicao/criacao no frontend

### Alterado
- API deixa de ser somente leitura de notas; documentacao de arquitetura e
  decisoes atualizada para o fluxo de escrita e edicao
- Painel de contexto (backlinks/grafo local) restrito a rota de nota
- Base de escrita, Fase 3 (Databases), empacotamento e releases consolidados
- Empacotamento e distribuicao: AppImage e .deb no Linux, NSIS .exe no Windows,
  pacote Arch nativo `.pkg.tar.zst` e pacote AUR `vaultbase-bin` construido a
  partir do `.deb` da release
- Versao unica em todos os artefatos (`scripts/bump_version.py`,
  `scripts/check_versions.py`) e endpoint `GET /version`
- Workflows de CI corrigidos para Linux/Windows e validacao do pacote Arch

### Corrigido
- Leitura de versao no lint do AUR e scripts de build do sidecar no Windows
- Estados de erro, carregamento e conflito nas telas de nota e criacao

## [0.1.0] - 2026-12-18

### Adicionado
- Backend FastAPI + SQLite com indexacao de vault local-first
- Busca full-text (FTS5), resolucao de links e grafo global/local
- Base minima de escrita da Fase 2 (escrita atomica, ETag/If-Match, round-trip YAML)
- Fase 3 (Databases): definicoes .vbase, propriedades tipadas, motor de consulta
  parametrizado, views Tabela, Kanban e Calendario
- Desktop Tauri 2 com backend como sidecar local (PyInstaller)
- Autenticacao local por token Bearer e TrustedHostMiddleware

[Unreleased]: https://github.com/gabrielnmaia-dev/VaultBase/compare/v0.2.1...HEAD
[0.2.1]: https://github.com/gabrielnmaia-dev/VaultBase/releases/tag/v0.2.1
[0.2.0]: https://github.com/gabrielnmaia-dev/VaultBase/releases/tag/v0.2.0
[0.1.0]: https://github.com/gabrielnmaia-dev/VaultBase/releases/tag/v0.1.0
