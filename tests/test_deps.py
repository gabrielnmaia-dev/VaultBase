import sqlite3
from types import SimpleNamespace

import pytest

from app.core.db import SCHEMA_VERSION, get_conn, init_schema
from app.deps import get_db, get_vault_path


def make_request(tmp_path):
    app = SimpleNamespace(state=SimpleNamespace(db_path=tmp_path / "index.db", vault_path=tmp_path))
    return SimpleNamespace(app=app)


def test_get_db_yields_connection_and_closes_it(tmp_path):
    request = make_request(tmp_path)
    generator = get_db(request)

    conn = next(generator)
    conn.execute("SELECT 1")
    generator.close()

    with pytest.raises(sqlite3.ProgrammingError):
        conn.execute("SELECT 1")


def test_get_vault_path_reads_app_state(tmp_path):
    request = make_request(tmp_path)

    assert get_vault_path(request) == tmp_path


def test_get_conn_uses_wal_and_foreign_keys(tmp_path):
    conn = get_conn(tmp_path / "index.db")

    assert conn.execute("PRAGMA journal_mode").fetchone()[0] == "wal"
    assert conn.execute("PRAGMA foreign_keys").fetchone()[0] == 1
    # NORMAL = 1; com WAL, é seguro o suficiente para um índice descartável.
    assert conn.execute("PRAGMA synchronous").fetchone()[0] == 1

    init_schema(conn)
    assert conn.execute("PRAGMA user_version").fetchone()[0] == SCHEMA_VERSION
