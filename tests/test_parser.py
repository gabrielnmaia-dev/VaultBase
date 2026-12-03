from app.core.parser import parse_note


def test_parses_frontmatter_and_title(tmp_path):
    note = tmp_path / "nota.md"
    note.write_text("---\ntags: [dev, python]\n---\n# Minha nota\n\ncorpo\n", encoding="utf-8")

    parsed = parse_note(note)

    assert parsed["title"] == "Minha nota"
    assert parsed["tags"] == ["dev", "python"]
    assert parsed["content"] == "# Minha nota\n\ncorpo"


def test_falls_back_to_stem(tmp_path):
    note = tmp_path / "solto.md"
    note.write_text("sem titulo", encoding="utf-8")

    assert parse_note(note)["title"] == "solto"
