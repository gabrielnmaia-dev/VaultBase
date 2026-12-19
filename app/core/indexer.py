import logging
import sqlite3
from pathlib import Path

from app.core.parser import ParseError, parse_note
from app.core.props import extract_indexed_prop

logger = logging.getLogger(__name__)


def _rel_path(vault: Path, path: str | Path) -> tuple[Path, str]:
    vault = Path(vault).resolve()
    file = Path(path)
    if not file.is_absolute():
        file = vault / file
    file = file.resolve()
    return file, file.relative_to(vault).as_posix()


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

    with conn:
        conn.execute("DELETE FROM tags WHERE note_path = ?", (rel,))
        conn.execute("DELETE FROM props WHERE note_path = ?", (rel,))
        conn.execute("DELETE FROM links WHERE source_path = ?", (rel,))
        conn.execute(
            """
            INSERT INTO notes (path, stem, title, body, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(path) DO UPDATE SET
                stem = excluded.stem,
                title = excluded.title,
                body = excluded.body,
                updated_at = excluded.updated_at
            """,
            (rel, stem, parsed["title"], parsed["content"], updated_at),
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


def index_vault(conn: sqlite3.Connection, vault: str | Path) -> None:
    vault = Path(vault).resolve()
    files: dict[str, Path] = {}
    for file in vault.rglob("*.md"):
        if not file.is_file():
            continue
        rel = file.relative_to(vault).as_posix()
        # Symlink para fora da vault é ignorado (e a entrada antiga, se houver,
        # cai no bloco de remoção abaixo porque não entra em `files`).
        if not _is_hidden(rel) and _is_inside(vault, file):
            files[rel] = file

    known = {
        row["path"]: row["updated_at"]
        for row in conn.execute("SELECT path, updated_at FROM notes")
    }

    for rel, file in files.items():
        try:
            if known.get(rel) != file.stat().st_mtime:
                index_note(conn, vault, file)
        except (ParseError, OSError, ValueError) as exc:
            # Uma nota quebrada não pode impedir a indexação das demais.
            logger.warning("Falha ao indexar %s: %s", rel, exc)

    for rel in known.keys() - files.keys():
        remove_note(conn, rel)
