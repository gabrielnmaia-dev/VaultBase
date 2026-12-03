import re
from pathlib import Path

from app.core.parser import parse_note

LINK_RE = re.compile(r"\[\[([^\]]+)\]\]")


def _rel_path(vault: Path, path: str | Path) -> tuple[Path, str]:
    vault = Path(vault).resolve()
    file = Path(path)
    if not file.is_absolute():
        file = vault / file
    file = file.resolve()
    return file, file.relative_to(vault).as_posix()


def index_note(conn, vault, path: str | Path) -> None:
    file, rel = _rel_path(vault, path)
    parsed = parse_note(file)
    body = parsed["content"]
    links = set(LINK_RE.findall(body))

    with conn:
        conn.execute("DELETE FROM tags WHERE note_path = ?", (rel,))
        conn.execute("DELETE FROM props WHERE note_path = ?", (rel,))
        conn.execute("DELETE FROM links WHERE source_path = ?", (rel,))
        conn.execute(
            """
            INSERT INTO notes (path, title, body, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(path) DO UPDATE SET
                title = excluded.title,
                body = excluded.body,
                updated_at = excluded.updated_at
            """,
            (rel, parsed["title"], body, file.stat().st_mtime),
        )
        conn.executemany(
            "INSERT OR IGNORE INTO tags (note_path, tag) VALUES (?, ?)",
            [(rel, tag) for tag in parsed["tags"]],
        )
        conn.executemany(
            "INSERT OR REPLACE INTO props (note_path, key, value) VALUES (?, ?, ?)",
            [(rel, key, value) for key, value in parsed["meta"].items() if key != "tags"],
        )
        conn.executemany(
            "INSERT OR IGNORE INTO links (source_path, target) VALUES (?, ?)",
            [(rel, target) for target in links],
        )


def remove_note(conn, rel_path: str) -> None:
    with conn:
        conn.execute("DELETE FROM notes WHERE path = ?", (rel_path,))


def index_vault(conn, vault) -> None:
    vault = Path(vault).resolve()
    files = {
        file.relative_to(vault).as_posix(): file
        for file in vault.rglob("*.md")
        if file.is_file()
    }
    known = {
        row["path"]: row["updated_at"]
        for row in conn.execute("SELECT path, updated_at FROM notes")
    }

    for rel, file in files.items():
        if known.get(rel) != file.stat().st_mtime:
            index_note(conn, vault, file)

    for rel in known.keys() - files.keys():
        remove_note(conn, rel)
