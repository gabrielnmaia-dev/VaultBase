from app.core.yaml_rt import dump_vbase_roundtrip, update_frontmatter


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
    assert updated.index("title:") < updated.index("status:") < updated.index("prioridade:")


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
            {"id": "tabela", "name": "Tabela", "type": "table", "columns": ["title", "status"]}
        ],
    }
    dumped = dump_vbase_roundtrip(raw, new_def)

    assert "# Definição principal" in dumped
    assert "# onde ficam as notas" in dumped
    assert "tag: projeto" in dumped
    assert "feito" in dumped
