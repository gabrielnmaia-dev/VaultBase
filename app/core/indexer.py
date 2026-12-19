import json
import logging
import sqlite3
import time
from pathlib import Path

from app.core.database_schema import parse_database_yaml
from app.core.parser import ParseError, parse_note
from app.core.props import extract_indexed_prop
from app.core.vault import compute_version, rel_path_posix

logger = logging.getLogger(__name__)


def _rel_path(vault: Path, path: str | Path) -> tuple[Path, str]:
    vault = Path(vault).resolve()
    file = Path(path)
    if not file.is_absolute():
        file = vault / file
    file = file.resolve()
    return file, rel_path_posix(vault, file)


def _is_hidden(rel_path: str) -> bool:
    return any(part.startswith(".") for part in Path(rel_path).parts)


def _is_inside(vault: Path, file: Path) -> bool:
    """Segue symlinks e garante que o alvo real continua dentro da vault."""
    try:
        file.resolve().relative_to(vault)
    except (OSError, RuntimeError, ValueError):
        # RuntimeError cobre loop de symlinks; ValueError, alvo fora da vault.
        return False
    return True


def index_note(conn: sqlite3.Connection, vault: str | Path, path: str | Path) -> None:
    file, rel = _rel_path(vault, path)
    # O mtime precisa ser lido antes do parse: se o arquivo mudar durante a
    # leitura, o índice fica com o mtime antigo e a próxima passada reindexa.
    updated_at = file.stat().st_mtime
    parsed = parse_note(file)
    stem = Path(rel).stem
    # Hash do conteúdo completo para detecção de mudanças independentemente
    # do mtime (crítico no Windows, onde a granularidade do mtime pode ser
    # de ~1s e não detectar escritas rápidas sucessivas).
    content_hash = compute_version(file.read_bytes())

    with conn:
        conn.execute("DELETE FROM tags WHERE note_path = ?", (rel,))
        conn.execute("DELETE FROM props WHERE note_path = ?", (rel,))
        conn.execute("DELETE FROM links WHERE source_path = ?", (rel,))
        conn.execute(
            """
            INSERT INTO notes (path, stem, title, body, updated_at, content_hash)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(path) DO UPDATE SET
                stem = excluded.stem,
                title = excluded.title,
                body = excluded.body,
                updated_at = excluded.updated_at,
                content_hash = excluded.content_hash
            """,
            (rel, stem, parsed["title"], parsed["content"], updated_at, content_hash),
        )
        conn.executemany(
            "INSERT OR IGNORE INTO tags (note_path, tag) VALUES (?, ?)",
            [(rel, tag) for tag in parsed["tags"]],
        )
        prop_rows = []
        for key, value in parsed["meta"].items():
            if key in {"tags", "title"}:
                continue
            cols = extract_indexed_prop(value)
            prop_rows.append(
                (
                    rel,
                    str(key),
                    cols["value_json"],
                    cols["value_type"],
                    cols["value_text"],
                    cols["value_num"],
                    cols["value_date"],
                )
            )
        conn.executemany(
            """
            INSERT OR REPLACE INTO props
                (note_path, key, value_json, value_type, value_text, value_num, value_date)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            prop_rows,
        )
        conn.executemany(
            "INSERT OR IGNORE INTO links (source_path, target) VALUES (?, ?)",
            [(rel, target) for target in parsed["links"]],
        )


def remove_note(conn: sqlite3.Connection, rel_path: str) -> None:
    with conn:
        conn.execute("DELETE FROM notes WHERE path = ?", (rel_path,))


def index_database(
    conn: sqlite3.Connection, vault: str | Path, path: str | Path
) -> None:
    """Indexa um arquivo .vbase sem nunca derrubar o indexador em caso de erro."""
    file, rel = _rel_path(vault, path)
    updated_at = file.stat().st_mtime
    default_name = Path(rel).stem
    try:
        raw_text = file.read_text(encoding="utf-8")
        definition, errors = parse_database_yaml(raw_text, default_name=default_name)
    except (OSError, UnicodeDecodeError) as exc:
        definition = None
        errors = [f"falha ao ler arquivo: {exc}"]

    name = definition.name if definition is not None else default_name
    definition_json = (
        json.dumps(definition.model_dump(mode="json"), ensure_ascii=False)
        if definition is not None
        else None
    )
    errors_json = json.dumps(errors, ensure_ascii=False)

    with conn:
        conn.execute(
            """
            INSERT INTO databases (path, name, definition_json, errors_json, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(path) DO UPDATE SET
                name = excluded.name,
                definition_json = excluded.definition_json,
                errors_json = excluded.errors_json,
                updated_at = excluded.updated_at
            """,
            (rel, name, definition_json, errors_json, updated_at),
        )


def remove_database(conn: sqlite3.Connection, rel_path: str) -> None:
    with conn:
        conn.execute("DELETE FROM databases WHERE path = ?", (rel_path,))


def index_vault(conn: sqlite3.Connection, vault: str | Path) -> None:
    vault = Path(vault).resolve()
    files: dict[str, Path] = {}
    for file in vault.rglob("*.md"):
        if not file.is_file():
            continue
        # Symlink para fora da vault é ignorado (e a entrada antiga, se houver,
        # cai no bloco de remoção abaixo porque não entra em `files`). A
        # verificação _is_inside vem antes de rel_path_posix porque o resolve()
        # de um symlink externo aponta para fora da vault e falharia no
        # relative_to.
        if not _is_inside(vault, file):
            continue
        rel = rel_path_posix(vault, file)
        if not _is_hidden(rel):
            files[rel] = file

    now = time.time()
    known = {
        row["path"]: {
            "updated_at": row["updated_at"],
            "content_hash": row["content_hash"] or "",
        }
        for row in conn.execute("SELECT path, updated_at, content_hash FROM notes")
    }

    for rel, file in files.items():
        try:
            stat = file.stat()
            mtime = stat.st_mtime
            entry = known.get(rel)
            # Suspeito: modificado há menos de 2s (granularidade do mtime no
            # Windows pode não detectar escritas rápidas). Nesses casos, confere
            # o hash do conteúdo para decidir se precisa reindexar.
            recent = (now - mtime) < 2.0
            if entry is None:
                index_note(conn, vault, file)
            elif recent:
                current_hash = compute_version(file.read_bytes())
                if entry["content_hash"] != current_hash:
                    index_note(conn, vault, file)
            elif entry["updated_at"] != mtime:
                index_note(conn, vault, file)
        except (ParseError, OSError, ValueError) as exc:
            # Uma nota quebrada não pode impedir a indexação das demais.
            logger.warning("Falha ao indexar %s: %s", rel, exc)

    for rel in known.keys() - files.keys():
        remove_note(conn, rel)

    # Indexação separada das definições .vbase (não entram em notes/FTS/grafo).
    db_files: dict[str, Path] = {}
    for file in vault.rglob("*.vbase"):
        if not file.is_file():
            continue
        if not _is_inside(vault, file):
            continue
        rel = rel_path_posix(vault, file)
        if not _is_hidden(rel):
            db_files[rel] = file

    known_dbs = {
        row["path"]: row["updated_at"]
        for row in conn.execute("SELECT path, updated_at FROM databases")
    }
    for rel, file in db_files.items():
        try:
            if known_dbs.get(rel) != file.stat().st_mtime:
                index_database(conn, vault, file)
        except (OSError, ValueError) as exc:
            logger.warning("Falha ao indexar database %s: %s", rel, exc)

    for rel in known_dbs.keys() - db_files.keys():
        remove_database(conn, rel)
