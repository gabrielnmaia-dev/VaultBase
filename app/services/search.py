import sqlite3

from app.core.search import search_notes as search_notes_core


def search(
    conn: sqlite3.Connection,
    q: str,
    tag: str | None = None,
    limit: int = 20,
    offset: int = 0,
) -> list[dict]:
    rows = search_notes_core(conn, q, tag=tag, limit=limit, offset=offset)
    return [dict(row) for row in rows]
