import sqlite3
from pathlib import Path

from app.core import graph as graph_core
from app.core.vault import resolve_note_path
from app.services.notes import NoteNotFound


def get_graph(
    conn: sqlite3.Connection,
    tag: str | None = None,
    folder: str | None = None,
    include_unresolved: bool = False,
    include_orphans: bool = True,
    max_nodes: int = 2000,
) -> dict:
    return graph_core.build_graph(
        conn,
        tag=tag,
        folder=folder,
        include_unresolved=include_unresolved,
        include_orphans=include_orphans,
        max_nodes=max_nodes,
    )


def get_local_graph(
    conn: sqlite3.Connection,
    vault: Path,
    path: str,
    depth: int,
) -> dict:
    resolved = resolve_note_path(vault, path)
    rel = resolved.relative_to(Path(vault).resolve()).as_posix()
    exists = conn.execute("SELECT 1 FROM notes WHERE path = ?", (rel,)).fetchone()
    if exists is None:
        raise NoteNotFound(rel)
    return graph_core.build_local_graph(conn, rel, depth)
