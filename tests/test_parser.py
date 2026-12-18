from datetime import date

import pytest

from app.core.parser import parse_note


def test_parses_frontmatter_title_tags_and_content(tmp_path):
    note = tmp_path / "nota.md"
    note.write_text(
        "---\ntitle: Título do frontmatter\ntags: [dev, python]\n---\n# Heading\n\ncorpo\n",
        encoding="utf-8",
    )

    parsed = parse_note(note)

    assert parsed["title"] == "Título do frontmatter"
    assert parsed["tags"] == ["dev", "python"]
    assert parsed["content"] == "# Heading\n\ncorpo"


def test_title_falls_back_to_stem(tmp_path):
    note = tmp_path / "solto.md"
    note.write_text("sem titulo", encoding="utf-8")

    assert parse_note(note)["title"] == "solto"


def test_tags_accept_single_string(tmp_path):
    note = tmp_path / "nota.md"
    note.write_text("---\ntags: dev\n---\ncorpo\n", encoding="utf-8")

    assert parse_note(note)["tags"] == ["dev"]


def test_tags_accept_comma_separated_string(tmp_path):
    note = tmp_path / "nota.md"
    note.write_text('---\ntags: "dev, python"\n---\ncorpo\n', encoding="utf-8")

    assert parse_note(note)["tags"] == ["dev", "python"]


def test_props_keep_list_dict_and_date_types(tmp_path):
    note = tmp_path / "nota.md"
    note.write_text(
        "---\n"
        "lista: [a, b]\n"
        "mapa: {x: 1}\n"
        "data: 2024-01-02\n"
        "tags: [dev]\n"
        "---\n"
        "corpo\n",
        encoding="utf-8",
    )

    parsed = parse_note(note)

    assert parsed["meta"]["lista"] == ["a", "b"]
    assert parsed["meta"]["mapa"] == {"x": 1}
    assert parsed["meta"]["data"] == date(2024, 1, 2)
    assert parsed["tags"] == ["dev"]


def test_extracts_link_targets_without_alias_or_section(tmp_path):
    note = tmp_path / "nota.md"
    note.write_text(
        "[[Alvo]] [[Alvo|alias]] [[Outro#Seção]] [[#local]]\n",
        encoding="utf-8",
    )

    assert parse_note(note)["links"] == ["Alvo", "Outro"]


def test_extracts_links_with_path_and_md_suffix(tmp_path):
    note = tmp_path / "nota.md"
    note.write_text(
        "[[pasta/Nota]] [[pasta/Nota|alias]] [[Nota.md]] [[pasta/Outra.md#Seção]]\n",
        encoding="utf-8",
    )

    assert parse_note(note)["links"] == [
        "pasta/Nota",
        "Nota.md",
        "pasta/Outra.md",
    ]


def test_ignores_embeds(tmp_path):
    note = tmp_path / "nota.md"
    note.write_text("![[imagem.png]] ![[Nota]] [[Real]]\n", encoding="utf-8")

    assert parse_note(note)["links"] == ["Real"]


def test_ignores_links_inside_inline_code(tmp_path):
    note = tmp_path / "nota.md"
    note.write_text("`[[inline]]` e [[real]]\n", encoding="utf-8")

    assert parse_note(note)["links"] == ["real"]


def test_ignores_links_inside_code_fences(tmp_path):
    note = tmp_path / "nota.md"
    note.write_text("```\n[[fence]]\n```\n[[real]]\n", encoding="utf-8")

    assert parse_note(note)["links"] == ["real"]


def test_invalid_yaml_raises_value_error(tmp_path):
    note = tmp_path / "quebrada.md"
    note.write_text("---\ntags: [quebrado\n---\ncorpo\n", encoding="utf-8")

    with pytest.raises(ValueError):
        parse_note(note)
