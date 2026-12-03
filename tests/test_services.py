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
