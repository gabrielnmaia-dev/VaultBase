# Decisao de licenca do VaultBase

**Este documento nao escolhe a licenca.** Ele compara as opcoes para que o
dono do projeto possa decidir. O campo `license` no `PKGBUILD` e o arquivo
`LICENSE` estao com marcador `CHANGEME` ate que a licenca seja definida.

## Comparativo de licencas

| Licenca | Tipo | Permissao comercial | Copyleft | Patentes | Compatibilidade com dependencias |
|---|---|---|---|---|---|
| **MIT** | Permissiva | Sim | Nao | Nao | Alta (compatível com quase tudo) |
| **Apache-2.0** | Permissiva | Sim | Nao | Sim (concessao expressa) | Alta |
| **GPL-3.0** | Copyleft forte | Sim | Sim (derivados devem ser GPL) | Sim | Media (incompativel com permissivas restritas) |
| **AGPL-3.0** | Copyleft forte (rede) | Sim | Sim (inclui uso como serviço) | Sim | Baixa (muito restritiva) |
| **Proprietária** | Restrita | Somente com licenca | Nao | Depende do contrato | N/A (fonte fechada) |

## Consequencias praticas para o VaultBase

### MIT / Apache-2.0 (recomendado para local-first)
- Permite uso comercial, modificacao e distribuicao sem obrigar derivados a
  abrir o codigo.
- Compatível com as dependencias atuais (Python, Rust, Node, Tauri).
- **Apache-2.0** adiciona concessao expressa de patentes, o que e uma
  vantagem se o projeto crescer.

### GPL-3.0
- Qualquer trabalho derivado distribuído deve ser licenciado sob GPL-3.0.
- Pode criar atrito com contribuidores que querem usar o VaultBase em
  produtos proprietários.
- Incompatível com algumas dependencias de licenca mais restritiva.

### AGPL-3.0
- Exige abertura do codigo mesmo quando o software e usado como serviço
  (SaaS), nao apenas distribuido.
- Muito restritiva para um aplicativo desktop local-first; pode afastar
  empresas.

### Proprietária
- Fonte fechada, controle total do mantenedor.
- Incompatível com o espirito de código aberto/local-first e com a
  maioria das dependencias de codigo aberto do projeto.

## Licencas das dependencias

O projeto depende de (lista parcial, verificar com `pip-licenses` e
`license-checker` antes de finalizar):

### Python (`requirements.txt` + `requirements-dev.txt`)
- `fastapi` — MIT
- `uvicorn` — BSD-3-Clause
- `pydantic` — MIT
- `python-frontmatter` — MIT
- `ruamel.yaml` — MIT
- `watchdog` — BSD-3-Clause
- `pytest` — MIT
- `ruff` — MIT/BSD

### Rust (`Cargo.toml`)
- `tauri` — MIT/Apache-2.0 (dual)
- `tauri-plugin-shell/dialog/http/store` — MIT/Apache-2.0
- `serde` — MIT/Apache-2.0
- `getrandom` — MIT/Apache-2.0
- `libc` — MIT/Apache-2.0

### Node (`frontend/package.json`)
- `react` — MIT
- `vite` — MIT
- `eslint` — MIT
- `@tanstack/*` — MIT
- `@dnd-kit/core` — MIT

## Conclusao

Todas as dependencias principais usam licencas permissivas (MIT/Apache-2.0/BSD),
o que significa que qualquer escolha entre **MIT** e **Apache-2.0** para o
VaultBase nao cria conflitos de licenca.

**Recomendacao:** escolher entre MIT e Apache-2.0. Evitar GPL/AGPL para nao
restringir o uso comercial e nao criar incompatibilidade com dependencias.

## Proximos passos

1. O dono escolhe a licenca (MIT, Apache-2.0, GPL-3.0, AGPL-3.0 ou
   proprietária).
2. Atualizar o arquivo `LICENSE` com o texto da licenca escolhida.
3. Atualizar o campo `license` no `packaging/aur/vaultbase-bin/PKGBUILD`
   (substituir `CHANGEME`).
4. Remover o warning do CI que verifica o marcador `CHANGEME`.
