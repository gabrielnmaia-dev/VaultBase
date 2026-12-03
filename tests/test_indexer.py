from app.core.db import get_conn, init_schema
from app.core.indexer import index_note, index_vault, remove_note


def make_conn(tmp_path):
    conn = get_conn(tmp_path / "index.db")
    init_schema(conn)
    return conn


def test_index_note_fills_all_tables(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    note = vault / "nota.md"
    note.write_text(
        "---\ntags: [dev, python]\nstatus: rascunho\n---\n# Minha nota\n\n[[Obsidian]] e [[Notion]]\n",
        encoding="utf-8",
    )
    conn = make_conn(tmp_path)

    index_note(conn, vault, note)

    assert conn.execute("SELECT title FROM notes").fetchone()["title"] == "Minha nota"
    assert [r["tag"] for r in conn.execute("SELECT tag FROM tags ORDER BY tag")] == ["dev", "python"]
    assert conn.execute("SELECT value FROM props WHERE key = 'status'").fetchone()["value"] == "rascunho"
    backlinks = conn.execute("SELECT source_path FROM links WHERE target = 'Obsidian'").fetchall()
    assert [r["source_path"] for r in backlinks] == ["nota.md"]


def test_reindex_replaces_children(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    note = vault / "nota.md"
    conn = make_conn(tmp_path)

    note.write_text("---\ntags: [antiga]\n---\n[[Antigo]]\n", encoding="utf-8")
    index_note(conn, vault, note)
    note.write_text("---\ntags: [nova]\n---\n[[Novo]]\n", encoding="utf-8")
    index_note(conn, vault, note)

    assert [r["tag"] for r in conn.execute("SELECT tag FROM tags")] == ["nova"]
    assert [r["target"] for r in conn.execute("SELECT target FROM links")] == ["Novo"]


def test_index_vault_skips_unchanged_and_removes_missing(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    (vault / "a.md").write_text("[[B]]\n", encoding="utf-8")
    (vault / "b.md").write_text("# B\n", encoding="utf-8")
    conn = make_conn(tmp_path)

    index_vault(conn, vault)
    assert conn.execute("SELECT COUNT(*) FROM notes").fetchone()[0] == 2

    # Body sentinela só sobrevive se a nota não for reindexada.
    conn.execute("UPDATE notes SET body = 'sentinel' WHERE path = 'a.md'")
    index_vault(conn, vault)
    assert conn.execute("SELECT body FROM notes WHERE path = 'a.md'").fetchone()["body"] == "sentinel"

    (vault / "a.md").unlink()
    index_vault(conn, vault)
    assert conn.execute("SELECT COUNT(*) FROM notes").fetchone()[0] == 1
    assert conn.execute("SELECT COUNT(*) FROM links").fetchone()[0] == 0
