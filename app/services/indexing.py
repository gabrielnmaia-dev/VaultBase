import sqlite3
from pathlib import Path

from app.core.db import init_schema
from app.core.indexer import index_vault


def rebuild(conn: sqlite3.Connection, vault: Path) -> None:
    # Garante schema mesmo se o rebuild for o primeiro acesso ao banco.
    init_schema(conn)
    index_vault(conn, vault)
