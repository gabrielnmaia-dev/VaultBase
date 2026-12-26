import os
import re
import sqlite3
import time
from collections.abc import Iterable, Mapping
from pathlib import Path
from typing import Any

from app.core.graph import build_target_resolver, resolve_links
from app.core.indexer import index_note, remove_note
from app.core.parser import CODE_FENCE_RE, INLINE_CODE_RE
from app.core.props import format_prop_for_note_detail
from app.core.vault import (
    atomic_write_text,
    compute_version,
    matches_etag,
    rel_path_posix,
    resolve_note_path,
    resolve_vault_folder,
)
from app.core.yaml_rt import render_note, split_note_document, update_frontmatter


class NoteNotFound(LookupError):
    """Nota não existe no índice."""


class NoteAlreadyExists(FileExistsError):
    """Já existe um arquivo de nota nesse caminho."""


class InvalidNote(ValueError):
    """Nota inválida (título vazio, caminho inseguro, etc.)."""


# Mesma lista usada para nomes de arquivo em databases: evita caracteres
# inválidos no Windows e separadores de caminho no título.
_UNSAFE_FILENAME_RE = re.compile(r'[<>:"/\\|?*\x00-\x1f]')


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


def _filename_from_title(title: str) -> str:
    safe = _UNSAFE_FILENAME_RE.sub("", title).strip(" .")
    return f"{safe or 'nota'}.md"


def create_note(
    conn: sqlite3.Connection,
    vault: Path,
    *,
    title: str,
    body: str = "",
    tags: list[str] | None = None,
    path: str | None = None,
    rel_path: str | None = None,
    folder: str | None = None,
) -> dict:
    """Cria uma nota nova (nunca sobrescreve) e a indexa imediatamente."""
    if not title or not title.strip():
        raise InvalidNote("título da nota não pode ser vazio")

    tags = tags or []
    vault_resolved = Path(vault).resolve()

    # aceita tanto 'path' quanto 'rel_path' (retrocompatibilidade)
    target_rel = rel_path if rel_path is not None else path

    if target_rel:
        target = resolve_note_path(vault_resolved, target_rel)
    else:
        folder_resolved = (
            resolve_vault_folder(vault_resolved, folder) if folder else vault_resolved
        )
        if folder_resolved.is_file():
            raise InvalidNote("a pasta informada é um arquivo")
        folder_rel = (
            folder_resolved.relative_to(vault_resolved).as_posix()
            if folder_resolved != vault_resolved
            else ""
        )
        rel = (
            f"{folder_rel}/{_filename_from_title(title)}"
            if folder_rel
            else _filename_from_title(title)
        )
        target = resolve_note_path(vault_resolved, rel)

    rel_path_final = rel_path_posix(vault_resolved, target)
    if target.exists():
        raise NoteAlreadyExists(rel_path_final)

    text = render_note(None, title=title, tags=tags, body=body)
    written_path = atomic_write_text(target, text)
    index_note(conn, vault_resolved, written_path)
    return get_note(conn, vault_resolved, rel_path_final)


def update_note(
    conn: sqlite3.Connection,
    vault: Path,
    rel_path: str,
    *,
    title: str,
    body: str,
    tags: list[str] | None = None,
    updates: Mapping[str, Any] | None = None,
    unset: Iterable[str] | None = None,
    set_props: Mapping[str, Any] | None = None,
    unset_props: Iterable[str] | None = None,
    if_match: str | None,
) -> dict:
    """Substitui título, corpo, tags e propriedades de uma nota existente."""
    if not title or not title.strip():
        raise InvalidNote("título da nota não pode ser vazio")

    tags = tags or []
    # aceita aliases set_props/unset_props (retrocompatibilidade com testes)
    if updates is None:
        updates = dict(set_props or {})
    if unset is None:
        unset = list(unset_props or [])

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
    updated_text = render_note(
        raw_text,
        title=title,
        tags=tags,
        body=body,
        updates=updates,
        unset=unset,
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


def get_backlinks(conn: sqlite3.Connection, vault: Path, rel_path: str) -> list[sqlite3.Row]:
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


# Mesmas regras do parser: ignora embeds e trechos de código; preserva o
# restante do wikilink (alias e seção) ao trocar apenas o alvo.
_CODE_SPANS_RE = re.compile(f"{CODE_FENCE_RE.pattern}|{INLINE_CODE_RE.pattern}")
_WIKILINK_FULL_RE = re.compile(r"(?<!!)\[\[([^\]|#\n]+)((?:[|#][^\]\n]*)?\]\])")


def _rewrite_link_segment(
    segment: str,
    resolver: Any,
    target_rel: str,
    new_target: str,
) -> tuple[str, int]:
    count = 0

    def replace(match: re.Match[str]) -> str:
        nonlocal count
        if resolver(match.group(1).strip()) != target_rel:
            return match.group(0)
        count += 1
        return f"[[{new_target}{match.group(2)}"

    return _WIKILINK_FULL_RE.sub(replace, segment), count


def _rewrite_body_links(
    body: str,
    resolver: Any,
    target_rel: str,
    new_target: str,
) -> tuple[str, int]:
    """Reescreve links no corpo fora de code fences/crases inline."""
    parts: list[str] = []
    total = 0
    position = 0
    for code_span in _CODE_SPANS_RE.finditer(body):
        rewritten, count = _rewrite_link_segment(
            body[position : code_span.start()], resolver, target_rel, new_target
        )
        parts.append(rewritten)
        total += count
        parts.append(code_span.group(0))
        position = code_span.end()
    rewritten, count = _rewrite_link_segment(
        body[position:], resolver, target_rel, new_target
    )
    parts.append(rewritten)
    total += count
    return "".join(parts), total


class InvalidMoveTarget(ValueError):
    """Destino de movimentação inválido (ex.: igual à origem)."""


def move_note(
    conn: sqlite3.Connection,
    vault: Path,
    rel_path: str,
    *,
    new_path: str,
    dry_run: bool,
    update_links: bool,
    new_title: str | None,
    if_match: str | None,
) -> dict:
    """Move uma nota e, opcionalmente, reescreve links que apontavam para ela."""
    vault_resolved = Path(vault).resolve()
    source_file = resolve_note_path(vault_resolved, rel_path)
    if not source_file.is_file():
        raise NoteNotFound(rel_path)
    from_rel = rel_path_posix(vault_resolved, source_file)

    dest_file = resolve_note_path(vault_resolved, new_path)
    to_rel = rel_path_posix(vault_resolved, dest_file)
    if dest_file == source_file:
        raise InvalidMoveTarget("o novo caminho deve ser diferente do atual")
    if dest_file.exists():
        raise NoteAlreadyExists(to_rel)

    if not if_match:
        raise PreconditionRequired("cabeçalho If-Match é obrigatório")
    raw_bytes = source_file.read_bytes()
    if not matches_etag(if_match, compute_version(raw_bytes)):
        raise VersionConflict(
            "a nota foi alterada no disco; recarregue antes de mover"
        )
    raw_text = raw_bytes.decode("utf-8")

    target_without_ext = (
        to_rel[:-3] if to_rel.lower().endswith(".md") else to_rel
    )
    titles = {
        row["path"]: row["title"]
        for row in conn.execute("SELECT path, title FROM notes")
    }
    overrides: dict[str, str] = {}
    updated_links: list[dict] = []

    if update_links:
        resolver = build_target_resolver(conn)
        resolved = resolve_links(conn)
        affected = sorted(
            {
                link.source
                for link in resolved
                if link.target_path == from_rel
            }
        )
        for note_rel in affected:
            note_file = resolve_note_path(vault_resolved, note_rel)
            if not note_file.is_file():
                continue
            original = note_file.read_text(encoding="utf-8")
            prefix, body = split_note_document(original)
            new_body, replacements = _rewrite_body_links(
                body, resolver, from_rel, target_without_ext
            )
            if replacements == 0:
                continue
            overrides[note_rel] = prefix + new_body
            updated_links.append(
                {
                    "path": note_rel,
                    "title": titles.get(note_rel, Path(note_rel).stem),
                    "replacements": replacements,
                }
            )

    title_update = (
        new_title.strip() if new_title and new_title.strip() else None
    )
    if title_update is not None:
        source_content = overrides.get(from_rel, raw_text)
        overrides[from_rel] = update_frontmatter(
            source_content, {"title": title_update}
        )

    if dry_run:
        return {
            "dry_run": True,
            "from_path": from_rel,
            "to_path": to_rel,
            "updated_links": updated_links,
            "note": None,
        }

    # Outras notas alteradas: grava atomicamente e reindexa cada uma.
    for note_rel, content in overrides.items():
        if note_rel == from_rel:
            continue
        note_file = resolve_note_path(vault_resolved, note_rel)
        written = atomic_write_text(note_file, content)
        index_note(conn, vault_resolved, written)

    source_content = overrides.get(from_rel, raw_text)
    if from_rel in overrides:
        atomic_write_text(source_file, source_content)
    dest_file.parent.mkdir(parents=True, exist_ok=True)
    os.replace(source_file, dest_file)

    # Remove o caminho antigo antes de indexar o novo para não duplicar.
    remove_note(conn, from_rel)
    index_note(conn, vault_resolved, dest_file)

    return {
        "dry_run": False,
        "from_path": from_rel,
        "to_path": to_rel,
        "updated_links": updated_links,
        "note": get_note(conn, vault_resolved, to_rel),
    }


def delete_note(
    conn: sqlite3.Connection,
    vault: Path,
    rel_path: str,
    *,
    if_match: str | None,
) -> dict:
    """Move a nota para .trash/ (operação explícita) e remove do índice."""
    vault_resolved = Path(vault).resolve()
    source_file = resolve_note_path(vault_resolved, rel_path)
    if not source_file.is_file():
        raise NoteNotFound(rel_path)
    from_rel = rel_path_posix(vault_resolved, source_file)

    if not if_match:
        raise PreconditionRequired("cabeçalho If-Match é obrigatório")
    raw_bytes = source_file.read_bytes()
    if not matches_etag(if_match, compute_version(raw_bytes)):
        raise VersionConflict(
            "a nota foi alterada no disco; recarregue antes de excluir"
        )

    trash_dir = vault_resolved / ".trash"
    trash_dir.mkdir(parents=True, exist_ok=True)
    base_name = source_file.name
    trash_file = trash_dir / base_name
    if trash_file.exists():
        stem = source_file.stem
        suffix = source_file.suffix
        stamp = time.strftime("%Y%m%d-%H%M%S")
        candidate = trash_dir / f"{stem}-{stamp}{suffix}"
        counter = 1
        while candidate.exists():
            candidate = trash_dir / f"{stem}-{stamp}-{counter}{suffix}"
            counter += 1
        trash_file = candidate

    os.replace(source_file, trash_file)
    remove_note(conn, from_rel)
    trash_rel = trash_file.relative_to(vault_resolved).as_posix()
    return {"status": "ok", "from_path": from_rel, "trash_path": trash_rel}
