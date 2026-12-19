import json
import logging
import os

import pytest

from app.core import indexer
from app.core.db import get_conn, init_schema
from app.core.indexer import index_note, index_vault, remove_note


def make_conn(tmp_path):
    conn = get_conn(tmp_path / "index.db")
    init_schema(conn)
    return conn


def write_note(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def test_index_note_fills_all_tables(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    note = vault / "nota.md"
    write_note(
        note,
        "---\ntitle: Minha nota\ntags: [dev, python]\nstatus: rascunho\n---\n"
        "# Heading\n\n[[Obsidian]] e [[Notion]]\n",
    )
    conn = make_conn(tmp_path)

    index_note(conn, vault, note)

    assert conn.execute("SELECT title FROM notes").fetchone()["title"] == "Minha nota"
    assert [r["tag"] for r in conn.execute("SELECT tag FROM tags ORDER BY tag")] == ["dev", "python"]
    assert (
        conn.execute(
            "SELECT value_text FROM props WHERE key = 'status'"
        ).fetchone()["value_text"]
        == "rascunho"
    )
    backlinks = conn.execute("SELECT source_path FROM links WHERE target = 'Obsidian'").fetchall()
    assert [r["source_path"] for r in backlinks] == ["nota.md"]


def test_props_are_serialized_as_text(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    note = vault / "props.md"
    write_note(
        note,
        "---\n"
        "lista: [a, b]\n"
        "mapa: {x: 1}\n"
        "data: 2024-01-02\n"
        "tags: [dev]\n"
        "---\n"
        "corpo\n",
    )
    conn = make_conn(tmp_path)

    index_note(conn, vault, note)

    props = {
        row["key"]: row
        for row in conn.execute(
            "SELECT key, value_json, value_text, value_type, value_date FROM props"
        )
    }
    assert json.loads(props["lista"]["value_json"]) == ["a", "b"]
    assert props["lista"]["value_type"] == "list"
    assert json.loads(props["mapa"]["value_json"]) == {"x": 1}
    assert props["data"]["value_type"] == "date"
    assert props["data"]["value_date"] == "2024-01-02"
    assert "tags" not in props


def test_links_strip_alias_and_section(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    note = vault / "nota.md"
    write_note(note, "[[Alvo]] [[Alvo|alias]] [[Outro#Seção]] [[#local]]\n")
    conn = make_conn(tmp_path)

    index_note(conn, vault, note)

    targets = [row["target"] for row in conn.execute("SELECT target FROM links ORDER BY target")]
    assert targets == ["Alvo", "Outro"]


def test_index_vault_ignores_hidden_directories(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "nota.md", "# Nota\n")
    write_note(vault / ".trash" / "velha.md", "# Velha\n")
    write_note(vault / ".obsidian" / "config.md", "# Config\n")
    write_note(vault / "sub" / ".rascunho" / "oculta.md", "# Oculta\n")
    write_note(vault / "sub" / "ok.md", "# Ok\n")
    conn = make_conn(tmp_path)

    index_vault(conn, vault)

    paths = [row["path"] for row in conn.execute("SELECT path FROM notes ORDER BY path")]
    assert paths == ["nota.md", "sub/ok.md"]


def test_index_vault_ignores_symlink_pointing_outside(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "ok.md", "# Ok\n")
    outside = tmp_path / "fora.md"
    outside.write_text("# Fora\n", encoding="utf-8")
    (vault / "link.md").symlink_to(outside)
    conn = make_conn(tmp_path)

    index_vault(conn, vault)

    paths = [row["path"] for row in conn.execute("SELECT path FROM notes ORDER BY path")]
    assert paths == ["ok.md"]


def test_index_vault_removes_note_that_became_outside_symlink(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    note = vault / "link.md"
    write_note(note, "# Link\n")
    outside = tmp_path / "fora.md"
    outside.write_text("# Fora\n", encoding="utf-8")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)
    assert conn.execute("SELECT COUNT(*) FROM notes").fetchone()[0] == 1

    note.unlink()
    note.symlink_to(outside)
    index_vault(conn, vault)

    assert conn.execute("SELECT COUNT(*) FROM notes").fetchone()[0] == 0


def test_invalid_yaml_does_not_break_indexing(tmp_path, caplog):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "boa.md", "# Boa\n")
    write_note(vault / "ruim.md", "---\ntags: [quebrado\n---\ncorpo\n")
    conn = make_conn(tmp_path)

    with caplog.at_level(logging.WARNING, logger="app.core.indexer"):
        index_vault(conn, vault)

    paths = [row["path"] for row in conn.execute("SELECT path FROM notes")]
    assert paths == ["boa.md"]
    assert any("ruim.md" in record.getMessage() for record in caplog.records)


def test_edited_note_does_not_duplicate(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    note = vault / "nota.md"
    conn = make_conn(tmp_path)

    write_note(note, "---\ntags: [antiga]\nprop: 1\n---\n[[Antigo]]\n")
    index_note(conn, vault, note)
    write_note(note, "---\ntags: [nova]\nprop: 2\n---\n[[Novo]]\n")
    index_note(conn, vault, note)

    assert conn.execute("SELECT COUNT(*) FROM notes").fetchone()[0] == 1
    assert [r["tag"] for r in conn.execute("SELECT tag FROM tags")] == ["nova"]
    assert (
        conn.execute("SELECT value_num FROM props WHERE key = 'prop'").fetchone()[
            "value_num"
        ]
        == 2.0
    )
    assert [r["target"] for r in conn.execute("SELECT target FROM links")] == ["Novo"]


def test_removed_note_removes_children(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    note = vault / "nota.md"
    write_note(note, "---\ntags: [dev]\n---\n[[Alvo]]\n")
    conn = make_conn(tmp_path)

    index_vault(conn, vault)
    note.unlink()
    index_vault(conn, vault)

    assert conn.execute("SELECT COUNT(*) FROM notes").fetchone()[0] == 0
    assert conn.execute("SELECT COUNT(*) FROM tags").fetchone()[0] == 0
    assert conn.execute("SELECT COUNT(*) FROM links").fetchone()[0] == 0


def test_stores_stem_and_compares_links_case_insensitively(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "Obsidian.md", "# Obsidian\n")
    write_note(vault / "fonte.md", "[[obsidian]]\n")
    conn = make_conn(tmp_path)

    index_vault(conn, vault)

    stem = conn.execute("SELECT stem FROM notes WHERE path = 'Obsidian.md'").fetchone()["stem"]
    assert stem == "Obsidian"
    backlinks = conn.execute(
        "SELECT source_path FROM links WHERE target = ? COLLATE NOCASE",
        ("Obsidian",),
    ).fetchall()
    assert [row["source_path"] for row in backlinks] == ["fonte.md"]


def test_reads_mtime_before_parsing(tmp_path, monkeypatch):
    vault = tmp_path / "vault"
    vault.mkdir()
    note = vault / "nota.md"
    write_note(note, "# Nota\n")
    original_mtime = note.stat().st_mtime
    conn = make_conn(tmp_path)
    real_parse = indexer.parse_note

    def parse_after_bumping_mtime(path):
        parsed = real_parse(path)
        os.utime(path, (original_mtime + 10, original_mtime + 10))
        return parsed

    monkeypatch.setattr(indexer, "parse_note", parse_after_bumping_mtime)

    index_note(conn, vault, note)

    stored = conn.execute("SELECT updated_at FROM notes").fetchone()["updated_at"]
    assert stored == pytest.approx(original_mtime)


def test_index_vault_skips_unchanged_and_removes_missing(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "a.md", "[[B]]\n")
    write_note(vault / "b.md", "# B\n")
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


def test_remove_note_is_idempotent(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    conn = make_conn(tmp_path)

    remove_note(conn, "nao-existe.md")

    assert conn.execute("SELECT COUNT(*) FROM notes").fetchone()[0] == 0
