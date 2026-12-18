import sqlite3
import threading
from pathlib import Path

from app.core.db import init_schema
from app.core.indexer import index_vault

# Serializa reconstruções: apenas uma index_vault por vez. O watcher e o
# endpoint /index/rebuild compartilham o mesmo lock, então um rebuild
# solicitado enquanto o watcher reindexa espera em vez de competir pelo banco.
_rebuild_lock = threading.Lock()


def rebuild(conn: sqlite3.Connection, vault: Path) -> None:
    # Garante schema mesmo se o rebuild for o primeiro acesso ao banco.
    with _rebuild_lock:
        init_schema(conn)
        index_vault(conn, vault)
