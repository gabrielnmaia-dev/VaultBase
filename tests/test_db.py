import sqlite3

from app.core.db import SCHEMA_VERSION, get_conn, init_schema
from app.core.indexer import index_note, remove_note

OLD_SCHEMA = """
CREATE TABLE notes (
    path TEXT PRIMARY KEY,
    stem TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    updated_at REAL NOT NULL
);
CREATE TABLE tags (
    note_path TEXT NOT NULL REFERENCES notes(path) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    PRIMARY KEY (note_path, tag)
);
CREATE TABLE props (
    note_path TEXT NOT NULL REFERENCES notes(path) ON DELETE CASCADE,
    key TEXT NOT NULL,
    value TEXT,
    PRIMARY KEY (note_path, key)
);
CREATE TABLE links (
    source_path TEXT NOT NULL REFERENCES notes(path) ON DELETE CASCADE,
    target TEXT NOT NULL,
    PRIMARY KEY (source_path, target)
);
"""


def make_conn(tmp_path):
    conn = get_conn(tmp_path / "index.db")
    init_schema(conn)
    return conn


def write_note(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def fts_count(conn, term):
    return conn.execute(
        "SELECT COUNT(*) FROM notes_fts WHERE notes_fts MATCH ?",
        (f'"{term}"',),
    ).fetchone()[0]


def test_schema_version_and_fts_table(tmp_path):
    conn = make_conn(tmp_path)

    assert SCHEMA_VERSION == 4
    assert conn.execute("PRAGMA user_version").fetchone()[0] == 4
    tables = {
        row["name"]
        for row in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
    }
    assert "notes_fts" in tables
    assert "databases" in tables

    props_cols = {
        row["name"] for row in conn.execute("PRAGMA table_info(props)").fetchall()
    }
    assert {
        "note_path",
        "key",
        "value_json",
        "value_type",
        "value_text",
        "value_num",
        "value_date",
    }.issubset(props_cols)

    indexes = {
        row["name"]
        for row in conn.execute("SELECT name FROM sqlite_master WHERE type = 'index'")
    }
    assert "idx_props_key_text" in indexes
    assert "idx_props_key_num" in indexes
    assert "idx_props_key_date" in indexes


def test_insert_populates_fts(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    note = vault / "nota.md"
    write_note(note, "# Nota\n\nconteudo pesquisavel\n")
    conn = make_conn(tmp_path)

    index_note(conn, vault, note)

    assert fts_count(conn, "pesquisavel") == 1


def test_update_replaces_fts_row_without_duplicating(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    note = vault / "nota.md"
    conn = make_conn(tmp_path)

    write_note(note, "palavra antiga\n")
    index_note(conn, vault, note)
    write_note(note, "palavra nova\n")
    index_note(conn, vault, note)

    assert fts_count(conn, "antiga") == 0
    assert fts_count(conn, "nova") == 1
    assert conn.execute("SELECT COUNT(*) FROM notes_fts").fetchone()[0] == 1


def test_delete_removes_fts_row(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    note = vault / "nota.md"
    write_note(note, "conteudo\n")
    conn = make_conn(tmp_path)
    index_note(conn, vault, note)

    remove_note(conn, "nota.md")

    assert conn.execute("SELECT COUNT(*) FROM notes_fts").fetchone()[0] == 0


def test_fts_delete_and_insert_use_rowid(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    note = vault / "nota.md"
    write_note(note, "conteudo\n")
    conn = make_conn(tmp_path)
    index_note(conn, vault, note)

    # Simula renomeação direta no banco: se o trigger apagasse por path, a
    # linha antiga ficaria órfã na FTS.
    conn.execute("UPDATE notes SET path = 'renomeada.md' WHERE path = 'nota.md'")
    conn.commit()

    rows = conn.execute("SELECT path FROM notes_fts").fetchall()
    assert [row["path"] for row in rows] == ["renomeada.md"]


def test_fts_path_column_is_unindexed(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    note = vault / "segredo.md"
    write_note(note, "---\ntitle: Outro\n---\ntexto qualquer\n")
    conn = make_conn(tmp_path)
    index_note(conn, vault, note)

    assert fts_count(conn, "segredo") == 0


def test_init_schema_migrates_old_version(tmp_path):
    db_path = tmp_path / "index.db"
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.executescript(OLD_SCHEMA)
    conn.execute(
        "INSERT INTO notes (path, stem, title, body, updated_at) "
        "VALUES ('velha.md', 'velha', 'Velha', 'corpo', 1.0)"
    )
    conn.execute("PRAGMA user_version = 1")
    conn.commit()

    init_schema(conn)

    assert conn.execute("PRAGMA user_version").fetchone()[0] == SCHEMA_VERSION
    assert conn.execute("SELECT COUNT(*) FROM notes").fetchone()[0] == 0
    assert conn.execute("SELECT COUNT(*) FROM notes_fts").fetchone()[0] == 0
