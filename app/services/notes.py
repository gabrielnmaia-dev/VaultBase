import re
import sqlite3
from collections.abc import Iterable, Mapping, Sequence
from pathlib import Path
from typing import Any

from app.core.graph import resolve_links
from app.core.indexer import index_note
from app.core.props import format_prop_for_note_detail
from app.core.vault import (
    atomic_write_text,
    compute_version,
    matches_etag,
    rel_path_posix,
    resolve_note_path,
    resolve_vault_folder,
)
from app.core.yaml_rt import update_frontmatter, update_note_content

_UNSAFE_FILENAME_RE = re.compile(r'[<>:"/\\|?*\x00-\x1f]')


class NoteNotFound(LookupError):
    """Nota não existe no índice."""


class NoteAlreadyExists(FileExistsError):
    """Já existe uma nota no caminho de criação solicitado."""


class InvalidNote(ValueError):
    """Dados de nota inválidos (por exemplo, título vazio)."""


class PreconditionRequired(ValueError):
    """Cabeçalho If-Match ausente em operação de escrita."""


class VersionConflict(RuntimeError):
    """Versão da nota no disco diverge do If-Match enviado."""


def _to_rel(vault: Path, rel_path: str) -> str:
    resolved = resolve_note_path(vault, rel_path)
    return resolved.relative_to(Path(vault).resolve()).as_posix()


def _read_version(file_path: Path) -> str:
    if not file_path.is_file():
        return ""
    return compute_version(file_path.read_bytes())


def list_notes(conn: sqlite3.Connection, tag: str | None = None) -> list[sqlite3.Row]:
    if tag is None:
        return conn.execute(
            "SELECT path, title, updated_at FROM notes ORDER BY path"
        ).fetchall()
    return conn.execute(
        """
        SELECT n.path, n.title, n.updated_at
        FROM notes AS n
        WHERE EXISTS (
            SELECT 1 FROM tags AS t
            WHERE t.note_path = n.path AND t.tag = ?
        )
        ORDER BY n.path
        """,
        (tag,),
    ).fetchall()


def get_note(conn: sqlite3.Connection, vault: Path, rel_path: str) -> dict:
    rel = _to_rel(vault, rel_path)
    row = conn.execute(
        "SELECT path, title, body, updated_at FROM notes WHERE path = ?",
        (rel,),
    ).fetchone()
    if row is None:
        raise NoteNotFound(rel)

    tags = [
        item["tag"]
        for item in conn.execute(
            "SELECT tag FROM tags WHERE note_path = ? ORDER BY tag", (rel,)
        )
    ]
    props = {
        item["key"]: format_prop_for_note_detail(item["value_json"], item["value_text"])
        for item in conn.execute(
            "SELECT key, value_json, value_text FROM props WHERE note_path = ? ORDER BY key",
            (rel,),
        )
    }
    links = [
        item["target"]
        for item in conn.execute(
            "SELECT target FROM links WHERE source_path = ? ORDER BY target", (rel,)
        )
    ]

    file_path = resolve_note_path(vault, rel)
    version = _read_version(file_path)

    return {
        "path": row["path"],
        "title": row["title"],
        "body": row["body"],
        "updated_at": row["updated_at"],
        "version": version,
        "tags": tags,
        "props": props,
        "links": links,
    }


def _normalize_title(title: str) -> str:
    clean_title = title.strip()
    if not clean_title:
        raise InvalidNote("o título da nota não pode ser vazio")
    return clean_title


def _normalize_tags(tags: Sequence[str]) -> list[str]:
    """Remove espaços, descarta vazios e evita tags duplicadas na ordem enviada."""
    result: list[str] = []
    for raw in tags:
        tag = str(raw).strip()
        if tag and tag not in result:
            result.append(tag)
    return result


def _slug_filename(title: str) -> str:
    # Mesmo critério usado nas linhas de database: remove caracteres inválidos
    # em nomes de arquivo e evita arquivos ocultos iniciados por ponto.
    cleaned = _UNSAFE_FILENAME_RE.sub("", title).strip().strip(".")
    return cleaned or "Nova nota"


def create_note(
    conn: sqlite3.Connection,
    vault: Path,
    *,
    title: str,
    body: str = "",
    tags: Sequence[str] = (),
    rel_path: str | None = None,
    folder: str | None = None,
) -> dict:
    """Cria uma nota nova sem nunca sobrescrever um arquivo existente."""
    clean_title = _normalize_title(title)
    clean_tags = _normalize_tags(tags)

    if rel_path and rel_path.strip():
        candidate = rel_path.strip()
    else:
        folder_path = resolve_vault_folder(vault, folder or "")
        if folder_path.exists() and not folder_path.is_dir():
            raise InvalidNote("a pasta informada não é um diretório")
        folder_rel = folder_path.relative_to(Path(vault).resolve()).as_posix()
        filename = f"{_slug_filename(clean_title)}.md"
        candidate = f"{folder_rel}/{filename}" if folder_rel != "." else filename

    file_path = resolve_note_path(vault, candidate)
    rel = rel_path_posix(vault, file_path)
    if file_path.exists():
        raise NoteAlreadyExists(f"já existe uma nota em {rel}")

    frontmatter: dict[str, Any] = {"title": clean_title}
    if clean_tags:
        frontmatter["tags"] = clean_tags

    # Renderiza um arquivo novo do zero: o corpo informado é literal e não deve
    # ser confundido com um frontmatter existente caso comece com "---".
    content = update_note_content("", updates=frontmatter, body=body)
    # Escrita atômica + reindexação imediata na mesma requisição.
    written_path = atomic_write_text(file_path, content)
    index_note(conn, vault, written_path)
    return get_note(conn, vault, rel)


def update_note(
    conn: sqlite3.Connection,
    vault: Path,
    rel_path: str,
    *,
    title: str,
    body: str,
    tags: Sequence[str],
    set_props: Mapping[str, Any] | None = None,
    unset_props: Iterable[str] = (),
    if_match: str | None,
) -> dict:
    """Salva título, corpo, tags e propriedades de uma nota existente."""
    file_path = resolve_note_path(vault, rel_path)
    if not file_path.is_file():
        raise NoteNotFound(rel_path)

    if not if_match:
        raise PreconditionRequired("cabeçalho If-Match é obrigatório")

    raw_bytes = file_path.read_bytes()
    current_version = compute_version(raw_bytes)
    if not matches_etag(if_match, current_version):
        raise VersionConflict(
            "a nota foi alterada no disco; recarregue antes de salvar"
        )

    clean_title = _normalize_title(title)
    clean_tags = _normalize_tags(tags)

    updates = dict(set_props or {})
    # title e tags são controlados pelos campos dedicados, não pelo mapa livre.
    updates.pop("title", None)
    updates.pop("tags", None)
    unset = [key for key in unset_props if key not in {"title", "tags"}]

    updates["title"] = clean_title
    if clean_tags:
        updates["tags"] = clean_tags
    else:
        unset.append("tags")

    raw_text = raw_bytes.decode("utf-8")
    updated_text = update_note_content(
        raw_text, updates=updates, unset=unset, body=body
    )
    written_path = atomic_write_text(file_path, updated_text)
    index_note(conn, vault, written_path)
    return get_note(conn, vault, rel_path)


def patch_note_properties(
    conn: sqlite3.Connection,
    vault: Path,
    rel_path: str,
    updates: Mapping[str, Any],
    unset: Iterable[str],
    if_match: str | None,
) -> dict:
    file_path = resolve_note_path(vault, rel_path)
    if not file_path.is_file():
        raise NoteNotFound(rel_path)

    if not if_match:
        raise PreconditionRequired("cabeçalho If-Match é obrigatório")

    raw_bytes = file_path.read_bytes()
    current_version = compute_version(raw_bytes)
    if not matches_etag(if_match, current_version):
        raise VersionConflict(
            "a nota foi alterada no disco; recarregue antes de salvar"
        )

    raw_text = raw_bytes.decode("utf-8")
    updated_text = update_frontmatter(raw_text, updates=updates, unset=unset)
    # Reindexação forçada após escrita pela API: o índice é atualizado
    # imediatamente com o conteúdo gravado, não confiando apenas no mtime
    # (crítico no Windows, onde a granularidade do mtime pode ser ~1s).
    written_path = atomic_write_text(file_path, updated_text)
    index_note(conn, vault, written_path)
    return get_note(conn, vault, rel_path)


def get_backlinks(
    conn: sqlite3.Connection, vault: Path, rel_path: str
) -> list[sqlite3.Row]:
    rel = _to_rel(vault, rel_path)
    if conn.execute("SELECT 1 FROM notes WHERE path = ?", (rel,)).fetchone() is None:
        raise NoteNotFound(rel)

    # Backlinks usam a mesma resolução de links do grafo (stem, caminho, .md e
    # sem diferenciar maiúsculas). Auto-links não contam como backlink.
    sources = {
        link.source
        for link in resolve_links(conn)
        if link.target_path == rel and link.source != rel
    }
    return [
        row
        for row in conn.execute("SELECT path, title FROM notes ORDER BY path")
        if row["path"] in sources
    ]
