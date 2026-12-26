import pytest

from app.core.db import get_conn, init_schema
from app.core.indexer import index_vault
from app.core.vault import UnsafePathError
from app.services import indexing, notes, tags


@pytest.fixture
def indexed(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    (vault / "alvo.md").write_text("---\ntitle: Alvo\n---\n# Alvo\n", encoding="utf-8")
    (vault / "nota.md").write_text(
        "---\ntitle: Minha nota\ntags: [dev, python]\nstatus: rascunho\n---\n"
        "[[ALVO]] e [[Outro|alias]]\n",
        encoding="utf-8",
    )
    (vault / "outra.md").write_text(
        "---\ntitle: Outra\ntags: [python]\n---\ncorpo\n",
        encoding="utf-8",
    )
    conn = get_conn(tmp_path / "index.db")
    init_schema(conn)
    index_vault(conn, vault)
    return conn, vault


def test_list_notes_orders_and_filters_by_tag(indexed):
    conn, _ = indexed

    assert [row["path"] for row in notes.list_notes(conn)] == [
        "alvo.md",
        "nota.md",
        "outra.md",
    ]
    assert [row["path"] for row in notes.list_notes(conn, "dev")] == ["nota.md"]
    assert [row["path"] for row in notes.list_notes(conn, "python")] == [
        "nota.md",
        "outra.md",
    ]


def test_get_note_returns_detail(indexed):
    conn, vault = indexed

    note = notes.get_note(conn, vault, "nota.md")

    assert note["title"] == "Minha nota"
    assert note["tags"] == ["dev", "python"]
    assert note["props"] == {"status": "rascunho"}
    assert note["links"] == ["ALVO", "Outro"]
    assert note["body"] == "[[ALVO]] e [[Outro|alias]]"


def test_get_note_rejects_unsafe_path_and_missing_note(indexed):
    conn, vault = indexed

    with pytest.raises(UnsafePathError):
        notes.get_note(conn, vault, "../fora.md")
    with pytest.raises(notes.NoteNotFound):
        notes.get_note(conn, vault, "nao-existe.md")


def test_get_backlinks_is_case_insensitive(indexed):
    conn, vault = indexed

    backlinks = notes.get_backlinks(conn, vault, "alvo.md")

    assert [row["path"] for row in backlinks] == ["nota.md"]


def test_list_tags_is_sorted_and_unique(indexed):
    conn, _ = indexed

    assert tags.list_tags(conn) == ["dev", "python"]


def test_rebuild_is_idempotent(indexed):
    conn, vault = indexed

    indexing.rebuild(conn, vault)
    indexing.rebuild(conn, vault)

    assert conn.execute("SELECT COUNT(*) FROM notes").fetchone()[0] == 3
    assert conn.execute("SELECT COUNT(*) FROM links").fetchone()[0] == 2


def test_create_note_derives_safe_path_and_reindexes(indexed):
    conn, vault = indexed

    created = notes.create_note(
        conn,
        vault,
        title="Plano: 2026/Q1?",
        folder="Projetos/2026",
        body="Primeiro rascunho",
        tags=["dev", " dev ", "planejamento"],
    )

    assert created["path"] == "Projetos/2026/Plano 2026Q1.md"
    assert created["title"] == "Plano: 2026/Q1?"
    assert created["tags"] == ["dev", "planejamento"]
    assert created["body"] == "Primeiro rascunho"
    assert (
        (vault / created["path"])
        .read_text(encoding="utf-8")
        .endswith("Primeiro rascunho\n")
    )
    assert any(row["path"] == created["path"] for row in notes.list_notes(conn))


def test_create_note_keeps_literal_body_even_if_it_starts_with_frontmatter(indexed):
    conn, vault = indexed
    body = "---\ntitle: não é frontmatter\n---\nTexto literal"

    created = notes.create_note(conn, vault, title="Literal", body=body)

    assert created["title"] == "Literal"
    assert created["body"] == body
    assert created["props"] == {}


def test_create_note_rejects_folder_that_is_a_file(indexed):
    conn, vault = indexed

    with pytest.raises(notes.InvalidNote):
        notes.create_note(conn, vault, title="Nova", folder="alvo.md")


def test_create_note_never_overwrites_existing(indexed):
    conn, vault = indexed
    original = (vault / "alvo.md").read_text(encoding="utf-8")

    with pytest.raises(notes.NoteAlreadyExists):
        notes.create_note(conn, vault, title="Outro", rel_path="alvo.md")

    assert (vault / "alvo.md").read_text(encoding="utf-8") == original


def test_update_note_preserves_frontmatter_and_reindexes(indexed):
    conn, vault = indexed
    detail = notes.get_note(conn, vault, "nota.md")

    updated = notes.update_note(
        conn,
        vault,
        "nota.md",
        title="Título novo",
        body="Agora cita [[Outra]]",
        tags=["python", "novo"],
        set_props={"status": "feito", "prazo": "2026-12-31"},
        unset_props=["cliente"],
        if_match=detail["version"],
    )

    assert updated["title"] == "Título novo"
    assert updated["body"] == "Agora cita [[Outra]]"
    assert updated["tags"] == ["novo", "python"]
    assert updated["props"]["status"] == "feito"
    assert updated["props"]["prazo"] == "2026-12-31"
    assert updated["links"] == ["Outra"]
    assert updated["version"] != detail["version"]
    assert [row["path"] for row in notes.list_notes(conn, "novo")] == ["nota.md"]
    assert notes.get_note(conn, vault, "nota.md")["title"] == "Título novo"


def test_update_note_checks_required_data(indexed):
    conn, vault = indexed

    with pytest.raises(notes.PreconditionRequired):
        notes.update_note(
            conn,
            vault,
            "nota.md",
            title="X",
            body="Y",
            tags=[],
            if_match=None,
        )
    with pytest.raises(notes.VersionConflict):
        notes.update_note(
            conn,
            vault,
            "nota.md",
            title="X",
            body="Y",
            tags=[],
            if_match="0000000000000000",
        )
    with pytest.raises(notes.InvalidNote):
        notes.update_note(
            conn,
            vault,
            "nota.md",
            title="   ",
            body="Y",
            tags=[],
            if_match=notes.get_note(conn, vault, "nota.md")["version"],
        )
