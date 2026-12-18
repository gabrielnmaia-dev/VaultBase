import sqlite3
from pathlib import Path

# Versão do schema do índice. O SQLite é descartável: quando a versão muda,
# recriamos as tabelas em vez de fazer ALTER TABLE parcial.
SCHEMA_VERSION = 1

SCHEMA = """
CREATE TABLE IF NOT EXISTS notes (
    path TEXT PRIMARY KEY,
    stem TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    updated_at REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS tags (
    note_path TEXT NOT NULL REFERENCES notes(path) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    PRIMARY KEY (note_path, tag)
);

CREATE TABLE IF NOT EXISTS props (
    note_path TEXT NOT NULL REFERENCES notes(path) ON DELETE CASCADE,
    key TEXT NOT NULL,
    value TEXT,
    PRIMARY KEY (note_path, key)
);

CREATE TABLE IF NOT EXISTS links (
    source_path TEXT NOT NULL REFERENCES notes(path) ON DELETE CASCADE,
    target TEXT NOT NULL,
    PRIMARY KEY (source_path, target)
);

CREATE INDEX IF NOT EXISTS idx_tags_tag ON tags(tag);
CREATE INDEX IF NOT EXISTS idx_props_key_value ON props(key, value);
CREATE INDEX IF NOT EXISTS idx_links_target_nocase ON links(target COLLATE NOCASE);
"""


def get_conn(
    db_path: str | Path, check_same_thread: bool = True
) -> sqlite3.Connection:
    db_path = Path(db_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    # O watcher usa uma conexão de longa duração a partir de threads de timer,
    # por isso abre com check_same_thread=False e serializa os acessos com lock.
    conn = sqlite3.connect(db_path, check_same_thread=check_same_thread)
    conn.row_factory = sqlite3.Row
    # Precisa ser por conexão; o sqlite3 não herda PRAGMA entre conexões.
    # foreign_keys ativa integridade referencial (cascade). WAL permite leitura
    # concorrente com escrita. busy_timeout evita "database is locked" quando
    # o watcher e o endpoint de rebuild acessam o banco ao mesmo tempo.
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    # NORMAL reduz fsync por transação; com WAL, o risco é perder as últimas
    # transações em queda de energia, aceitável para um índice reconstruível.
    conn.execute("PRAGMA synchronous = NORMAL")
    conn.execute("PRAGMA busy_timeout = 5000")
    return conn


def init_schema(conn: sqlite3.Connection) -> None:
    version = conn.execute("PRAGMA user_version").fetchone()[0]
    if version < SCHEMA_VERSION:
        conn.executescript(
            """
            DROP TABLE IF EXISTS links;
            DROP TABLE IF EXISTS props;
            DROP TABLE IF EXISTS tags;
            DROP TABLE IF EXISTS notes;
            """
        )
    conn.executescript(SCHEMA)
    conn.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
    conn.commit()
