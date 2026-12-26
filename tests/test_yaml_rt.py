from app.core.yaml_rt import (
    dump_vbase_roundtrip,
    update_frontmatter,
    update_note_content,
)


def test_update_frontmatter_preserves_comments_order_and_body():
    raw = (
        "---\n"
        "# comentário principal\n"
        "title: Minha Nota\n"
        "status: ideia  # comentário inline\n"
        "prioridade: 2\n"
        "---\n"
        "\n"
        "Corpo **preservado** exatamente.\n"
        "Linha 2.\n"
    )
    updated = update_frontmatter(
        raw,
        updates={"status": "fazendo", "prazo": "2026-12-31"},
    )

    assert "# comentário principal" in updated
    assert "# comentário inline" in updated
    assert "status: fazendo" in updated
    assert "prazo: '2026-12-31'" in updated or "prazo: 2026-12-31" in updated
    assert updated.endswith("\nCorpo **preservado** exatamente.\nLinha 2.\n")
    assert (
        updated.index("title:")
        < updated.index("status:")
        < updated.index("prioridade:")
    )


def test_update_frontmatter_unset_removes_key():
    raw = "---\ntitle: Nota\nstatus: ideia\nprazo: 2026-01-01\n---\nCorpo\n"
    updated = update_frontmatter(raw, updates={}, unset=["prazo"])

    assert "prazo:" not in updated
    assert "status: ideia" in updated
    assert updated.endswith("---\nCorpo\n")


def test_update_frontmatter_creates_block_when_missing():
    raw = "# Sem frontmatter\n\nTexto.\n"
    updated = update_frontmatter(raw, updates={"status": "ideia"})

    assert updated.startswith("---\nstatus: ideia\n---\n")
    assert updated.endswith("# Sem frontmatter\n\nTexto.\n")


def test_update_frontmatter_quotes_relation_wikilinks():
    raw = "---\ntitle: Projeto\n---\nCorpo\n"
    updated = update_frontmatter(
        raw,
        updates={"cliente": "[[Acme]]", "refs": ["[[Nota A]]", "[[Nota B]]"]},
    )

    assert 'cliente: "[[Acme]]"' in updated or "cliente: '[[Acme]]'" in updated
    assert '"[[Nota A]]"' in updated or "'[[Nota A]]'" in updated
    assert '"[[Nota B]]"' in updated or "'[[Nota B]]'" in updated


def test_update_frontmatter_handles_crlf_line_endings():
    raw = "---\r\ntitle: Win\r\nstatus: ideia\r\n---\r\nCorpo CRLF\r\n"
    updated = update_frontmatter(raw, updates={"status": "feito"})

    assert "\r\n" in updated
    assert "status: feito" in updated
    assert updated.endswith("Corpo CRLF\r\n")


def test_dump_vbase_roundtrip_preserves_comments():
    raw = (
        "# Definição principal\n"
        "source:\n"
        "  folder: Projetos/  # onde ficam as notas\n"
        "properties:\n"
        "  status:\n"
        "    type: select\n"
        "    options:\n"
        "      - ideia\n"
        "      - fazendo\n"
        "views:\n"
        "  - id: tabela\n"
        "    name: Tabela\n"
        "    type: table\n"
    )
    new_def = {
        "source": {"folder": "Projetos/", "where": {"tag": "projeto"}},
        "properties": {
            "status": {"type": "select", "options": ["ideia", "fazendo", "feito"]}
        },
        "views": [
            {
                "id": "tabela",
                "name": "Tabela",
                "type": "table",
                "columns": ["title", "status"],
            }
        ],
    }
    dumped = dump_vbase_roundtrip(raw, new_def)

    assert "# Definição principal" in dumped
    assert "# onde ficam as notas" in dumped
    assert "tag: projeto" in dumped
    assert "feito" in dumped


def test_update_note_content_creates_new_note_without_parsing_body():
    body = "---\ntitle: literal\n---\nTexto"

    created = update_note_content(
        "", updates={"title": "Nova", "tags": ["dev"]}, body=body
    )

    assert created.startswith("---\ntitle: Nova\ntags:\n  - dev\n---\n")
    assert created.endswith(body + "\n")


def test_update_note_content_replaces_body_and_preserves_comments():
    raw = (
        "---\n"
        "# comentário principal\n"
        "title: Minha Nota\n"
        "status: ideia  # comentário inline\n"
        "---\n"
        "\n"
        "Corpo antigo.\n"
    )

    updated = update_note_content(
        raw,
        updates={"title": "Novo título", "tags": ["dev"]},
        body="Linha 1\nLinha 2",
    )

    assert "# comentário principal" in updated
    assert "# comentário inline" in updated
    assert "title: Novo título" in updated
    assert "status: ideia" in updated
    assert updated.endswith("---\nLinha 1\nLinha 2\n")
    assert "Corpo antigo" not in updated


def test_update_note_content_preserves_crlf_and_empty_body():
    raw = "---\r\ntitle: Nota\r\n---\r\nCorpo\r\n"

    updated = update_note_content(raw, updates={}, body="")

    assert updated == "---\r\ntitle: Nota\r\n---\r\n"
