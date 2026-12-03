import sqlite3
from pathlib import Path

from app.core.indexer import index_vault


def rebuild(conn: sqlite3.Connection, vault: Path) -> None:
    index_vault(conn, vault)
