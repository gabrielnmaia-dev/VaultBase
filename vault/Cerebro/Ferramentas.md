---
title: Ferramentas MCP do VaultBase
tags:
  - cerebro
  - mcp
  - vaultbase
  - ferramentas
---
# Ferramentas MCP do VaultBase

O servidor MCP `vaultbase` expõe a API local do app VaultBase (descoberta automática do sidecar em `/proc`: porta + `API_TOKEN`).

- **Script:** `~/.local/share/vaultbase-mcp/vaultbase_mcp.py` (Python stdlib, sem dependências).
- **Config OpenCode:** `~/.config/opencode/opencode.json` (MCP global `vaultbase`).
- **Backend:** API HTTP em `127.0.0.1` na porta sorteada pelo app desktop; autenticação Bearer.

## Ferramentas disponíveis
| Ferramenta | Uso |
| --- | --- |
| `vault_info` | Ver backend, caminho da vault e health. |
| `vault_search` | Busca full-text (FTS5) com filtro opcional de tag. |
| `vault_list_notes` | Listar notas (filtro por tag). |
| `vault_read_note` | Ler nota (corpo, tags, props, links, version). |
| `vault_create_note` | Criar nota (título, corpo, tags, folder/path). |
| `vault_update_note` | Atualizar título/corpo/tags/props (com If-Match). |
| `vault_append_note` | Acrescentar Markdown ao final do corpo. |
| `vault_patch_properties` | Definir/remover propriedades do frontmatter. |
| `vault_backlinks` | Notas que apontam para a nota. |
| `vault_tags` | Tags da vault. |
| `vault_graph_local` | Subgrafo local (BFS, profundidade 1–3). |
| `vault_graph` | Grafo global com filtros. |
| `vault_rebuild_index` | Reconstruir o índice SQLite. |

## Relacionado
- [[Cerebro/Indice|Cérebro — Índice]]
- [[Cerebro/Contexto|Contexto atual e projetos]]
