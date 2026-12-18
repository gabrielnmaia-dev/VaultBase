import sqlite3
from pathlib import Path

from app.core.graph import resolve_links
from app.core.vault import resolve_note_path


class NoteNotFound(LookupError):
    """Nota não existe no índice."""


def _to_rel(vault: Path, rel_path: str) -> str:
    resolved = resolve_note_path(vault, rel_path)
    return resolved.relative_to(Path(vault).resolve()).as_posix()


def list_notes(conn: sqlite3.Connection, tag: str | None = None) -> list[sqlite3.Row]:
    if tag is None:
        return conn.execute(
            "SELECT path, title, updated_at FROM notes ORDER BY path"
        ).fetchall()
    return conn.execute(
        """
        SELECT n.path, n.title, n.updated_at
        FROM notes AS n
        WHERE EXISTS (
            SELECT 1 FROM tags AS t
            WHERE t.note_path = n.path AND t.tag = ?
        )
        ORDER BY n.path
        """,
        (tag,),
    ).fetchall()


def get_note(conn: sqlite3.Connection, vault: Path, rel_path: str) -> dict:
    rel = _to_rel(vault, rel_path)
    row = conn.execute(
        "SELECT path, title, body, updated_at FROM notes WHERE path = ?",
        (rel,),
    ).fetchone()
    if row is None:
        raise NoteNotFound(rel)

    tags = [
        item["tag"]
        for item in conn.execute(
            "SELECT tag FROM tags WHERE note_path = ? ORDER BY tag", (rel,)
        )
    ]
    props = {
        item["key"]: item["value"]
        for item in conn.execute(
            "SELECT key, value FROM props WHERE note_path = ? ORDER BY key", (rel,)
        )
    }
    links = [
        item["target"]
        for item in conn.execute(
            "SELECT target FROM links WHERE source_path = ? ORDER BY target", (rel,)
        )
    ]

    return {
        "path": row["path"],
        "title": row["title"],
        "body": row["body"],
        "updated_at": row["updated_at"],
        "tags": tags,
        "props": props,
        "links": links,
    }


def get_backlinks(conn: sqlite3.Connection, vault: Path, rel_path: str) -> list[sqlite3.Row]:
    rel = _to_rel(vault, rel_path)
    if conn.execute("SELECT 1 FROM notes WHERE path = ?", (rel,)).fetchone() is None:
        raise NoteNotFound(rel)

    # Backlinks usam a mesma resolução de links do grafo (stem, caminho, .md e
    # sem diferenciar maiúsculas). Auto-links não contam como backlink.
    sources = {
        link.source
        for link in resolve_links(conn)
        if link.target_path == rel and link.source != rel
    }
    return [
        row
        for row in conn.execute("SELECT path, title FROM notes ORDER BY path")
        if row["path"] in sources
    ]
