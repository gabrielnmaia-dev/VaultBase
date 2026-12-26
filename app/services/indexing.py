import sqlite3
import threading
import time
from pathlib import Path

from app.core.db import get_meta, init_schema
from app.core.indexer import index_vault
from app.services.folders import list_folders

# Serializa reconstruções: apenas uma index_vault por vez. O watcher e o
# endpoint /index/rebuild compartilham o mesmo lock, então um rebuild
# solicitado enquanto o watcher reindexa espera em vez de competir pelo banco.
_rebuild_lock = threading.Lock()


def _record_rebuild(conn: sqlite3.Connection, ok: bool) -> None:
    """Persiste data/hora e resultado do último rebuild na tabela meta."""
    with conn:
        conn.execute(
            """
            INSERT INTO meta (key, value) VALUES ('last_rebuild_at', ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value
            """,
            (str(time.time()),),
        )
        conn.execute(
            """
            INSERT INTO meta (key, value) VALUES ('last_rebuild_ok', ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value
            """,
            ("1" if ok else "0",),
        )


def rebuild(conn: sqlite3.Connection, vault: Path) -> None:
    # Garante schema mesmo se o rebuild for o primeiro acesso ao banco.
    with _rebuild_lock:
        init_schema(conn)
        try:
            index_vault(conn, vault)
        except Exception:
            _record_rebuild(conn, False)
            raise
        _record_rebuild(conn, True)


def reset(conn: sqlite3.Connection, vault: Path) -> int:
    """Limpa o índice e reindexa imediatamente a vault (fonte da verdade)."""
    with _rebuild_lock:
        init_schema(conn)
        with conn:
            # notes_fts é mantida por triggers; o DELETE explícito cobre
            # eventuais linhas órfãs de versões antigas.
            conn.execute("DELETE FROM tags")
            conn.execute("DELETE FROM props")
            conn.execute("DELETE FROM links")
            conn.execute("DELETE FROM databases")
            conn.execute("DELETE FROM notes")
            conn.execute("DELETE FROM notes_fts")
        try:
            index_vault(conn, vault)
        except Exception:
            _record_rebuild(conn, False)
            raise
        _record_rebuild(conn, True)
        return conn.execute("SELECT COUNT(*) FROM notes").fetchone()[0]


def status(conn: sqlite3.Connection, vault: Path) -> dict:
    meta = get_meta(conn)
    raw_at = meta.get("last_rebuild_at")
    try:
        last_rebuild_at = float(raw_at) if raw_at is not None else None
    except ValueError:
        last_rebuild_at = None
    return {
        "vault_path": str(Path(vault)),
        "note_count": conn.execute("SELECT COUNT(*) FROM notes").fetchone()[0],
        "folder_count": len(list_folders(vault)),
        "database_count": conn.execute("SELECT COUNT(*) FROM databases").fetchone()[0],
        "tag_count": conn.execute("SELECT COUNT(DISTINCT tag) FROM tags").fetchone()[0],
        "link_count": conn.execute("SELECT COUNT(*) FROM links").fetchone()[0],
        "last_rebuild_at": last_rebuild_at,
        "last_rebuild_ok": meta.get("last_rebuild_ok") == "1",
    }
