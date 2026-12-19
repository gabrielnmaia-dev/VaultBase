# Changelog do VaultBase

Todas as mudanças notaveis neste projeto serao documentadas neste arquivo.

O formato e baseado no [Keep a Changelog](https://keepachangelog.com/pt-BR/1.0.0/),
e este projeto segue o [Versionamento Semantico](https://semver.org/lang/pt-BR/).

## [Unreleased]

### Adicionado
- Empacotamento e distribuicao: AppImage e .deb no Linux, NSIS .exe no Windows
- Pacote AUR `vaultbase-bin` construido a partir do .deb da release
- Versao unica em todos os artefatos (scripts/bump_version.py, check_versions.py)
- Endpoint `GET /version` expondo a versao do backend

### Alterado
- Escopo ampliado: empacotamento e releases passam a estar no escopo

## [0.1.0] - 2026-12-18

### Adicionado
- Backend FastAPI + SQLite com indexacao de vault local-first
- Busca full-text (FTS5), resolucao de links e grafo global/local
- Base minima de escrita da Fase 2 (escrita atomica, ETag/If-Match, round-trip YAML)
- Fase 3 (Databases): definicoes .vbase, propriedades tipadas, motor de consulta
  parametrizado, views Tabela, Kanban e Calendario
- Desktop Tauri 2 com backend como sidecar local (PyInstaller)
- Autenticacao local por token Bearer e TrustedHostMiddleware

[Unreleased]: https://github.com/gabrielnmaia-dev/VaultBase/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/gabrielnmaia-dev/VaultBase/releases/tag/v0.1.0
