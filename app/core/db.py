import sqlite3
from pathlib import Path

# Versão do schema do índice. O SQLite é descartável: quando a versão muda,
# recriamos as tabelas em vez de fazer ALTER TABLE parcial.
# v2: tabela virtual notes_fts + triggers na notes.
# v3: tabela props tipada (value_json/type/text/num/date) + tabela databases.
# v4: coluna content_hash na notes para detecção de mudanças por hash (não
#     somente por mtime), importante no Windows onde a granularidade do mtime
#     pode ser de ~1s e não detectar escritas rápidas sucessivas.
# Nunca rodar VACUUM neste banco: o índice é descartável e reconstruído a partir
# da vault; VACUUM bloqueia o banco e reescreve o arquivo inteiro.
SCHEMA_VERSION = 4

SCHEMA = """
CREATE TABLE IF NOT EXISTS notes (
    path TEXT PRIMARY KEY,
    stem TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    updated_at REAL NOT NULL,
    content_hash TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS tags (
    note_path TEXT NOT NULL REFERENCES notes(path) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    PRIMARY KEY (note_path, tag)
);

CREATE TABLE IF NOT EXISTS props (
    note_path TEXT NOT NULL REFERENCES notes(path) ON DELETE CASCADE,
    key TEXT NOT NULL,
    value_json TEXT,
    value_type TEXT NOT NULL,
    value_text TEXT,
    value_num REAL,
    value_date TEXT,
    PRIMARY KEY (note_path, key)
);

CREATE TABLE IF NOT EXISTS links (
    source_path TEXT NOT NULL REFERENCES notes(path) ON DELETE CASCADE,
    target TEXT NOT NULL,
    PRIMARY KEY (source_path, target)
);

CREATE TABLE IF NOT EXISTS databases (
    path TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    definition_json TEXT,
    errors_json TEXT NOT NULL,
    updated_at REAL NOT NULL
);

-- Metadados pequenos do índice (ex.: último rebuild). Tabela aditiva não
-- exige bump de SCHEMA_VERSION: é criada com IF NOT EXISTS em todo init.
CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT
);

CREATE INDEX IF NOT EXISTS idx_tags_tag ON tags(tag);
CREATE INDEX IF NOT EXISTS idx_props_key_text ON props(key, value_text);
CREATE INDEX IF NOT EXISTS idx_props_key_num ON props(key, value_num);
CREATE INDEX IF NOT EXISTS idx_props_key_date ON props(key, value_date);
CREATE INDEX IF NOT EXISTS idx_links_target_nocase ON links(target COLLATE NOCASE);

-- Índice full-text independente (guarda o próprio conteúdo, não é external
-- content). O vínculo com notes é pelo rowid, nunca pelo path.
-- unicode61 remove_diacritics 2 -> "reuniao" casa "reunião".
CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
    path UNINDEXED,
    title,
    body,
    tokenize = 'unicode61 remove_diacritics 2'
);

-- Triggers mantêm a FTS em sincronia com a notes; o delete é sempre por rowid.
CREATE TRIGGER IF NOT EXISTS notes_ai AFTER INSERT ON notes BEGIN
    INSERT INTO notes_fts(rowid, path, title, body)
    VALUES (new.rowid, new.path, new.title, new.body);
END;

CREATE TRIGGER IF NOT EXISTS notes_ad AFTER DELETE ON notes BEGIN
    DELETE FROM notes_fts WHERE rowid = old.rowid;
END;

CREATE TRIGGER IF NOT EXISTS notes_au AFTER UPDATE ON notes BEGIN
    DELETE FROM notes_fts WHERE rowid = old.rowid;
    INSERT INTO notes_fts(rowid, path, title, body)
    VALUES (new.rowid, new.path, new.title, new.body);
END;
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
            DROP TRIGGER IF EXISTS notes_au;
            DROP TRIGGER IF EXISTS notes_ad;
            DROP TRIGGER IF EXISTS notes_ai;
            DROP TABLE IF EXISTS notes_fts;
            DROP TABLE IF EXISTS databases;
            DROP TABLE IF EXISTS links;
            DROP TABLE IF EXISTS props;
            DROP TABLE IF EXISTS tags;
            DROP TABLE IF EXISTS notes;
            """
        )
    conn.executescript(SCHEMA)
    conn.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
    conn.commit()


def set_meta(conn: sqlite3.Connection, key: str, value: str) -> None:
    with conn:
        conn.execute(
            """
            INSERT INTO meta (key, value) VALUES (?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value
            """,
            (key, value),
        )


def get_meta(conn: sqlite3.Connection) -> dict[str, str]:
    rows = conn.execute("SELECT key, value FROM meta").fetchall()
    return {row["key"]: row["value"] for row in rows}
