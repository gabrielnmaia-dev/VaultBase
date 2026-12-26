#!/usr/bin/env python3
"""Cria uma vault temporária de exemplo para capturas e testes de UI.

Uso: python scripts/seed_sample_vault.py /caminho/da/vault
Nunca aponta para a vault real do projeto.
"""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

NOTES: dict[str, tuple[str, list[str], str, dict[str, object]]] = {}


def add(path: str, title: str, tags: list[str], body: str, **props: object) -> None:
    NOTES[path] = (title, tags, body, props)


add(
    "Projetos/Atlas.md",
    "Atlas",
    ["projeto", "produto"],
    "# Atlas\n\nProjeto principal da equipe. Veja [[Projetos/Briefing]] e [[Estudos/Arquitetura]].\n\n## Objetivos\n\n- Lançar o fluxo de notas\n- Conectar [[Projetos/Sub/Checklist de lançamento]]\n\n## Notas\n\nReferência em [[Diario/2026-12-01]].\n",
    status="fazendo",
    prazo="2026-12-30",
    prioridade=3,
    ativo=True,
    cliente="[[Equipe Interna]]",
)
add(
    "Projetos/Briefing.md",
    "Briefing",
    ["projeto", "doc"],
    "# Briefing\n\nResumo do produto. Relacionado a [[Atlas]], [[Estudos/Pesquisa]] e [[Clientes/Contato]].\n\n## Escopo\n\n- Captura rápida\n- Databases\n",
    status="feito",
    prazo="2026-11-20",
    prioridade=2,
    ativo=True,
)
add(
    "Projetos/Sub/Checklist de lançamento.md",
    "Checklist de lançamento",
    ["projeto", "checklist"],
    "# Checklist de lançamento\n\n- [ ] Revisar [[Atlas]]\n- [ ] Publicar notas\n- [x] Definir escopo com [[Briefing]]\n\n> [!note]\n> Depende de [[Estudos/Arquitetura]].\n",
    status="ideia",
    prazo="2027-01-15",
    prioridade=5,
    ativo=False,
)
add(
    "Projetos/Equipe Interna.md",
    "Equipe Interna",
    ["cliente", "interno"],
    "Equipe responsável pelo [[Atlas]] e pelo [[Briefing]].\n\n## Pessoas\n\n- Ana\n- Bruno\n- Carla\n",
    status="fazendo",
    prazo="2026-12-22",
    prioridade=4,
    ativo=True,
)
add("Projetos/Ideias.md", "Ideias", ["projeto", "ideias"], "Ideias soltas:\n\n- Melhorar [[Pesquisa]]\n- Criar templates\n- Ver [[Diario/2026-12-02]]\n")
add("Projetos/Roadmap.md", "Roadmap", ["projeto"], "## Q1\n\n- [[Atlas]]\n- [[Checklist de lançamento]]\n\n## Q2\n\n- Integrações\n")

add(
    "Estudos/Arquitetura.md",
    "Arquitetura",
    ["estudo", "dev"],
    "# Arquitetura\n\nO backend é FastAPI + SQLite. A UI usa React e Vite. Ver [[Estudos/Frontend]] e [[Projetos/Atlas]].\n\n## Camadas\n\n1. API\n2. Serviços\n3. Núcleo puro\n",
)
add(
    "Estudos/Frontend.md",
    "Frontend",
    ["estudo", "dev", "ui"],
    "# Frontend\n\nTokens de design, componentes acessíveis e [[Estudos/Testes]].\n\n## Princípios\n\n- Simplicidade\n- Local-first\n- Sem CDN\n\nVeja também [[Estudos/React]].\n",
)
add(
    "Estudos/Pesquisa.md",
    "Pesquisa",
    ["estudo", "produto"],
    "# Pesquisa\n\nComparativo de ferramentas de notas. [[Arquitetura]] ajuda a entender o modelo. Relacionado a [[Frontend]].\n",
)
add(
    "Estudos/Testes.md",
    "Testes",
    ["estudo", "dev"],
    "# Testes\n\nPirâmide de testes: unitários no núcleo, Vitest no front e E2E com Playwright.\n\n```ts\nconst exemplo = [[Atlas]];\n```\n\n[[Estudos/Frontend]]\n",
)
add(
    "Estudos/React.md",
    "React",
    ["estudo", "dev"],
    "# React\n\nComponentes pequenos, estado de servidor via TanStack Query e contexto para layout.\n\n- [[Frontend]]\n- [[Testes]]\n",
)
add("Estudos/Livros.md", "Livros", ["estudo", "leitura"], "## Lidos\n\n- Designing Data-Intensive Applications\n- Refactoring UI\n\n## Fila\n\n- A Philosophy of Software Design\n")

add("Diario/2026-12-01.md", "2026-12-01", ["diario"], "# 2026-12-01\n\nComecei o [[Atlas]]. Li sobre [[Arquitetura]].\n")
add("Diario/2026-12-02.md", "2026-12-02", ["diario"], "# 2026-12-02\n\nRevisão do [[Briefing]] e da [[Pesquisa]].\n")
add("Diario/2026-12-03.md", "2026-12-03", ["diario"], "# 2026-12-03\n\nTestes de [[Frontend]].\n")
add("Diario/2026-12-04.md", "2026-12-04", ["diario"], "# 2026-12-04\n\nPlanejamento com a [[Equipe Interna]].\n")

add("Clientes/Contato.md", "Contato", ["cliente"], "# Contato\n\nPonto focal: [[Equipe Interna]].\n\n- email: contato@exemplo.local\n- telefone: 0000\n")
add("Clientes/Equipe Interna.md", "Equipe Interna (cliente)", ["cliente"], "Página do cliente. Ver [[Projetos/Atlas]].\n")

for index in range(1, 13):
    add(
        f"Notas/Nota {index:02d}.md",
        f"Nota {index:02d}",
        ["geral", "exemplo"] if index % 2 == 0 else ["geral"],
        f"# Nota {index:02d}\n\nConteúdo de exemplo {index}. Links para [[Atlas]] e [[Estudos/Frontend]].\n",
    )


def render(meta: dict[str, object], body: str, title: str, tags: list[str]) -> str:
    import json

    lines = ["---", f"title: {title}", "tags: [" + ", ".join(tags) + "]"]
    for key, value in meta.items():
        if isinstance(value, bool):
            lines.append(f"{key}: {'true' if value else 'false'}")
        elif isinstance(value, (int, float)):
            lines.append(f"{key}: {value}")
        elif value == "" or value is None:
            continue
        else:
            lines.append(f"{key}: {json.dumps(str(value), ensure_ascii=False)}")
    lines.append("---")
    return "\n".join(lines) + "\n" + body


def main() -> int:
    if len(sys.argv) != 2:
        print("uso: seed_sample_vault.py <vault>")
        return 2
    root = Path(sys.argv[1]).resolve()
    if root.exists():
        shutil.rmtree(root)
    root.mkdir(parents=True)
    (root / "Projetos" / "Sub").mkdir(parents=True)
    (root / "Diario").mkdir()
    (root / "Estudos").mkdir()
    (root / "Clientes").mkdir()
    (root / "Notas").mkdir()

    for rel, (title, tags, body, meta) in NOTES.items():
        target = root / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(render(meta, body, title, tags), encoding="utf-8")

    database = """name: Projetos
source:
  folder: Projetos
  where:
    tag: projeto
properties:
  status:
    type: select
    options: [ideia, fazendo, pausado, feito]
  prazo:
    type: date
  prioridade:
    type: number
  ativo:
    type: checkbox
  cliente:
    type: relation
views:
  - id: tabela
    name: Tabela
    type: table
    columns: [title, status, prazo, prioridade, cliente]
    sort: [{prop: prazo, dir: asc}]
    filter: null
  - id: kanban
    name: Kanban
    type: board
    group_by: status
  - id: agenda
    name: Agenda
    type: calendar
    date_prop: prazo
"""
    (root / "Projetos.vbase").write_text(database, encoding="utf-8")
    print(f"Vault de exemplo criada em {root} com {len(NOTES)} notas.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
