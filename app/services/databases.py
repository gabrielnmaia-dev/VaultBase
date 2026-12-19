import json
import re
import sqlite3
from pathlib import Path
from typing import Any

from app.core.database_schema import (
    DatabaseDefinition,
    format_validation_errors,
)
from app.core.indexer import index_database, index_note
from app.core.props import coerce_prop_value, normalize_relation_for_write
from app.core.query import InvalidQueryError, query_database_rows
from app.core.vault import (
    atomic_write_text,
    compute_version,
    matches_etag,
    resolve_note_path,
    resolve_vault_folder,
    resolve_vbase_path,
)
from app.core.yaml_rt import dump_vbase_roundtrip, update_frontmatter
from pydantic import ValidationError


class DatabaseNotFound(LookupError):
    """Database (.vbase) não existe no índice."""


class DatabaseAlreadyExists(FileExistsError):
    """Já existe um arquivo .vbase nesse caminho."""


class DatabaseHasErrors(ValueError):
    """A definição .vbase possui erros de validação e não pode ser consultada."""


class PreconditionRequired(ValueError):
    """Cabeçalho If-Match ausente em operação de escrita."""


class VersionConflict(RuntimeError):
    """Versão do arquivo .vbase diverge do If-Match enviado."""


_UNSAFE_FILENAME_RE = re.compile(r'[<>:"/\\|?*\x00-\x1f]')


def _to_rel_vbase(vault: Path, rel_path: str) -> str:
    resolved = resolve_vbase_path(vault, rel_path)
    return resolved.relative_to(Path(vault).resolve()).as_posix()


def _load_db_row(conn: sqlite3.Connection, rel: str) -> sqlite3.Row:
    row = conn.execute(
        "SELECT path, name, definition_json, errors_json, updated_at "
        "FROM databases WHERE path = ?",
        (rel,),
    ).fetchone()
    if row is None:
        raise DatabaseNotFound(rel)
    return row


def list_databases(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    rows = conn.execute(
        "SELECT path, name, definition_json, errors_json, updated_at "
        "FROM databases ORDER BY path"
    ).fetchall()
    result: list[dict[str, Any]] = []
    for row in rows:
        errors = json.loads(row["errors_json"])
        defn = (
            json.loads(row["definition_json"]) if row["definition_json"] else None
        )
        views_count = len(defn.get("views", [])) if isinstance(defn, dict) else 0
        result.append(
            {
                "path": row["path"],
                "name": row["name"],
                "has_errors": bool(errors),
                "errors": errors,
                "updated_at": row["updated_at"],
                "views_count": views_count,
            }
        )
    return result


def get_database(
    conn: sqlite3.Connection, vault: Path, rel_path: str
) -> dict[str, Any]:
    file_path = resolve_vbase_path(vault, rel_path)
    rel = file_path.relative_to(Path(vault).resolve()).as_posix()
    row = _load_db_row(conn, rel)
    version = compute_version(file_path.read_bytes()) if file_path.is_file() else ""
    defn = json.loads(row["definition_json"]) if row["definition_json"] else None
    errors = json.loads(row["errors_json"])
    return {
        "path": row["path"],
        "name": row["name"],
        "version": version,
        "definition": defn,
        "errors": errors,
        "updated_at": row["updated_at"],
    }


def _parse_definition_from_row(row: sqlite3.Row) -> DatabaseDefinition:
    if not row["definition_json"]:
        errors = json.loads(row["errors_json"])
        raise DatabaseHasErrors(
            f"database '{row['path']}' possui erros: {'; '.join(errors)}"
        )
    data = json.loads(row["definition_json"])
    return DatabaseDefinition.model_validate(data)


def get_database_rows(
    conn: sqlite3.Connection,
    vault: Path,
    rel_path: str,
    *,
    view_id: str | None = None,
    limit: int = 100,
    offset: int = 0,
    filter_json: str | None = None,
    sort_json: str | None = None,
) -> dict[str, Any]:
    rel = _to_rel_vbase(vault, rel_path)
    row = _load_db_row(conn, rel)
    defn = _parse_definition_from_row(row)

    extra_filter = None
    if filter_json is not None and filter_json.strip():
        try:
            parsed = json.loads(filter_json)
        except json.JSONDecodeError as exc:
            raise InvalidQueryError(f"filter JSON inválido: {exc}") from exc
        if not isinstance(parsed, dict):
            raise InvalidQueryError("filter deve ser um objeto JSON")
        extra_filter = parsed

    extra_sort = None
    if sort_json is not None and sort_json.strip():
        try:
            parsed = json.loads(sort_json)
        except json.JSONDecodeError as exc:
            raise InvalidQueryError(f"sort JSON inválido: {exc}") from exc
        if not isinstance(parsed, list):
            raise InvalidQueryError("sort deve ser uma lista JSON")
        extra_sort = parsed

    return query_database_rows(
        conn,
        vault,
        defn,
        view_id=view_id,
        limit=limit,
        offset=offset,
        extra_filter=extra_filter,
        extra_sort=extra_sort,
    )


def create_database(
    conn: sqlite3.Connection,
    vault: Path,
    payload: dict[str, Any],
) -> dict[str, Any]:
    raw_path = payload.get("path", "").strip()
    if raw_path and not raw_path.lower().endswith(".vbase"):
        raw_path = f"{raw_path}.vbase"
    file_path = resolve_vbase_path(vault, raw_path)
    if file_path.exists():
        raise DatabaseAlreadyExists(f"já existe uma database em {raw_path}")

    data = {
        "name": payload["name"],
        "source": payload.get("source") or {},
        "properties": payload.get("properties") or {},
        "views": payload.get("views")
        or [{"id": "tabela", "name": "Tabela", "type": "table"}],
    }
    try:
        defn = DatabaseDefinition.model_validate(data)
    except ValidationError as exc:
        raise InvalidQueryError("; ".join(format_validation_errors(exc))) from exc

    # Valida também a pasta de origem se declarada.
    if defn.source.folder:
        resolve_vault_folder(vault, defn.source.folder)

    dumped = dump_vbase_roundtrip(None, defn.model_dump(mode="json", exclude_none=True))
    atomic_write_text(file_path, dumped)
    index_database(conn, vault, file_path)
    rel = file_path.relative_to(Path(vault).resolve()).as_posix()
    return get_database(conn, vault, rel)


def update_database(
    conn: sqlite3.Connection,
    vault: Path,
    rel_path: str,
    payload: dict[str, Any],
    if_match: str | None,
) -> dict[str, Any]:
    file_path = resolve_vbase_path(vault, rel_path)
    if not file_path.is_file():
        raise DatabaseNotFound(rel_path)

    if not if_match:
        raise PreconditionRequired("cabeçalho If-Match é obrigatório")

    raw_bytes = file_path.read_bytes()
    current_version = compute_version(raw_bytes)
    if not matches_etag(if_match, current_version):
        raise VersionConflict(
            "a database foi alterada no disco; recarregue antes de salvar"
        )

    data = dict(payload)
    if not data.get("name"):
        data["name"] = file_path.stem

    try:
        defn = DatabaseDefinition.model_validate(data)
    except ValidationError as exc:
        raise InvalidQueryError("; ".join(format_validation_errors(exc))) from exc

    if defn.source.folder:
        resolve_vault_folder(vault, defn.source.folder)

    existing_text = raw_bytes.decode("utf-8")
    dumped = dump_vbase_roundtrip(
        existing_text, defn.model_dump(mode="json", exclude_none=True)
    )
    atomic_write_text(file_path, dumped)
    index_database(conn, vault, file_path)
    rel = file_path.relative_to(Path(vault).resolve()).as_posix()
    return get_database(conn, vault, rel)


def _slug_filename(title: str) -> str:
    cleaned = _UNSAFE_FILENAME_RE.sub("", title).strip().strip(".")
    return cleaned or "Nova nota"


def _pick_unique_note_path(folder: Path, base_name: str) -> Path:
    candidate = folder / f"{base_name}.md"
    if not candidate.exists():
        return candidate
    idx = 2
    while True:
        candidate = folder / f"{base_name} {idx}.md"
        if not candidate.exists():
            return candidate
        idx += 1


def create_database_row(
    conn: sqlite3.Connection,
    vault: Path,
    rel_path: str,
    *,
    title: str,
    props: dict[str, Any],
    template: str | None = None,
) -> dict[str, Any]:
    clean_title = title.strip()
    if not clean_title:
        raise InvalidQueryError("o título da linha não pode ser vazio")

    rel = _to_rel_vbase(vault, rel_path)
    row = _load_db_row(conn, rel)
    defn = _parse_definition_from_row(row)

    folder_path = resolve_vault_folder(vault, defn.source.folder or "")
    file_path = _pick_unique_note_path(folder_path, _slug_filename(clean_title))
    note_rel = file_path.relative_to(Path(vault).resolve()).as_posix()
    # Valida o caminho final contra as regras de .md da vault.
    resolve_note_path(vault, note_rel)

    frontmatter: dict[str, Any] = {"title": clean_title}
    tags: list[str] = []

    # Garante que a nova nota case com source.where.
    where = defn.source.where or {}
    for key, val in where.items():
        if key == "tag":
            items = val if isinstance(val, list) else [val]
            for item in items:
                t = str(item).strip()
                if t and t not in tags:
                    tags.append(t)
        elif key not in {"and", "or", "prop"}:
            frontmatter[key] = val

    # Aplica propriedades passadas na criação; relações sempre em string "[[X]]".
    for key, val in props.items():
        if key == "tags":
            extra = val if isinstance(val, list) else [val]
            for item in extra:
                t = str(item).strip()
                if t and t not in tags:
                    tags.append(t)
            continue
        prop_def = defn.properties.get(key)
        if prop_def is not None and prop_def.type == "relation" and val is not None:
            frontmatter[key] = normalize_relation_for_write(val)
        else:
            frontmatter[key] = val

    if tags:
        frontmatter["tags"] = tags

    body = (template or f"# {clean_title}\n").replace("{{title}}", clean_title)
    content = update_frontmatter(body, updates=frontmatter)
    atomic_write_text(file_path, content)
    index_note(conn, vault, file_path)

    version = compute_version(file_path.read_bytes())
    typed_props: dict[str, dict[str, Any]] = {}
    for key, prop_def in defn.properties.items():
        typed_props[key] = coerce_prop_value(
            frontmatter.get(key),
            declared_type=prop_def.type,
            options=prop_def.options or None,
        )
    for key, val in frontmatter.items():
        if key not in {"title", "tags"} and key not in typed_props:
            typed_props[key] = coerce_prop_value(val)

    folder_str = note_rel.rsplit("/", 1)[0] + "/" if "/" in note_rel else ""
    typed_props["title"] = {"value": clean_title, "type": "text", "valid": True}
    typed_props["path"] = {"value": note_rel, "type": "text", "valid": True}
    typed_props["folder"] = {"value": folder_str, "type": "text", "valid": True}
    typed_props["tags"] = {"value": tags, "type": "list", "valid": True}
    typed_props["updated"] = {
        "value": file_path.stat().st_mtime,
        "type": "number",
        "valid": True,
    }

    return {
        "path": note_rel,
        "title": clean_title,
        "version": version,
        "props": typed_props,
    }
