---
title: Cérebro — Índice
tags:
  - agente
  - cerebro
  - indice
status: ativo
atualizado_em: '2026-12-19'
---
# Cérebro — Índice

Esta vault é a **memória de longo prazo** do agente de IA. Funciona como um segundo cérebro no estilo Obsidian: arquivos Markdown, links [[wikilinks]], tags e properties no frontmatter.

## Como usar (para o agente)
1. **Antes de responder algo que dependa de contexto**, buscar aqui: `vault_search`.
2. Ler notas relevantes com `vault_read_note` (ex.: [[Cerebro/Preferencias|Preferências]] e [[Cerebro/Contexto]]).
3. Quando descobrir algo importante e duradouro (preferência, decisão, projeto, fato), **registrar na hora** com `vault_append_note`, `vault_create_note` ou `vault_patch_properties`.
4. Conectar notas relacionadas com [[wikilinks]] para fortalecer o grafo (backlinks).
5. Não guardar segredos, senhas ou tokens em notas.

## Notas do cérebro
- [[Cerebro/Preferencias|Preferências do usuário]]
- [[Cerebro/Contexto|Contexto atual e projetos]]
- [[Cerebro/Ferramentas|Ferramentas MCP do VaultBase]]
- [[Diario/2026-12-19|Diário — 19/12/2026]]

## Convenções
- Pastas: `Cerebro/` (memória estável), `Diario/` (registro cronológico), `Projetos/` (conhecimento por projeto).
- Frontmatter com `tags`, `status` e `atualizado_em` quando fizer sentido.
- Títulos em português; identificadores de caminho sem acento quando possível.
