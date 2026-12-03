import sqlite3
from collections.abc import Generator
from pathlib import Path

from fastapi import Request

from app.core.db import get_conn


def get_db(request: Request) -> Generator[sqlite3.Connection, None, None]:
    """Uma conexão por requisição, fechada no finally."""
    conn = get_conn(request.app.state.db_path)
    try:
        yield conn
    finally:
        conn.close()


def get_vault_path(request: Request) -> Path:
    return request.app.state.vault_path
