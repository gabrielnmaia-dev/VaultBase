import json
import sqlite3
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from app.core.database_schema import DatabaseDefinition, ViewDefinition
from app.core.props import coerce_prop_value
from app.core.vault import compute_version

ALLOWED_OPS = frozenset(
    {
        "eq",
        "neq",
        "contains",
        "not_contains",
        "gt",
        "gte",
        "lt",
        "lte",
        "before",
        "after",
        "in",
        "is_empty",
        "is_not_empty",
    }
)
ALLOWED_SORT_DIRS = frozenset({"asc", "desc"})
PSEUDO_PROPS = frozenset({"title", "path", "folder", "tags", "updated"})

MAX_FILTER_DEPTH = 6
MAX_FILTER_NODES = 50
MAX_SORT_RULES = 5
MAX_PROP_NAME_LEN = 128
MAX_LIMIT = 500

EMPTY_GROUP_KEY = "__empty__"


class InvalidQueryError(ValueError):
    """Filtro, ordenação ou paginação inválidos ou fora dos limites de segurança."""


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _validate_prop_name(name: Any) -> str:
    if not isinstance(name, str) or not name or len(name) > MAX_PROP_NAME_LEN:
        raise InvalidQueryError("nome de propriedade inválido")
    if "\x00" in name:
        raise InvalidQueryError("nome de propriedade inválido")
    return name


def _normalize_folder_prefix(folder: str | None) -> str | None:
    if not folder:
        return None
    cleaned = folder.strip().strip("/")
    if not cleaned:
        return None
    return f"{cleaned}/"


def _folder_expr() -> str:
    # Retorna "Projetos/" para "Projetos/a.md" e "" para "a.md".
    return (
        "CASE WHEN instr(n.path, '/') > 0 "
        "THEN substr(n.path, 1, length(n.path) - length(n.stem) - 3) "
        "ELSE '' END"
    )


def _prop_type_hint(defn: DatabaseDefinition, prop_name: str) -> str | None:
    prop_def = defn.properties.get(prop_name)
    return prop_def.type if prop_def is not None else None


def _compile_leaf(
    leaf: Mapping[str, Any], defn: DatabaseDefinition
) -> tuple[str, list[Any]]:
    prop = _validate_prop_name(leaf.get("prop"))
    op = leaf.get("op")
    if not isinstance(op, str) or op not in ALLOWED_OPS:
        raise InvalidQueryError(f"operador não permitido: {op!r}")
    value = leaf.get("value")

    if prop == "tags":
        return _compile_tags_condition(op, value)

    if prop in {"title", "path", "folder", "updated"}:
        return _compile_pseudo_scalar(prop, op, value)

    return _compile_user_prop(prop, op, value, _prop_type_hint(defn, prop))


def _compile_tags_condition(op: str, value: Any) -> tuple[str, list[Any]]:
    if op == "is_empty":
        return "NOT EXISTS (SELECT 1 FROM tags AS t WHERE t.note_path = n.path)", []
    if op == "is_not_empty":
        return "EXISTS (SELECT 1 FROM tags AS t WHERE t.note_path = n.path)", []
    if op == "eq":
        return (
            "EXISTS (SELECT 1 FROM tags AS t WHERE t.note_path = n.path AND lower(t.tag) = lower(?))",
            [str(value)],
        )
    if op == "neq":
        return (
            "NOT EXISTS (SELECT 1 FROM tags AS t WHERE t.note_path = n.path AND lower(t.tag) = lower(?))",
            [str(value)],
        )
    if op == "contains":
        pattern = f"%{_escape_like(str(value))}%"
        return (
            "EXISTS (SELECT 1 FROM tags AS t WHERE t.note_path = n.path AND lower(t.tag) LIKE lower(?) ESCAPE '\\')",
            [pattern],
        )
    if op == "not_contains":
        pattern = f"%{_escape_like(str(value))}%"
        return (
            "NOT EXISTS (SELECT 1 FROM tags AS t WHERE t.note_path = n.path AND lower(t.tag) LIKE lower(?) ESCAPE '\\')",
            [pattern],
        )
    if op == "in":
        items = value if isinstance(value, list) else [value]
        if not items:
            return "0 = 1", []
        placeholders = ", ".join("lower(?)" for _ in items)
        return (
            f"EXISTS (SELECT 1 FROM tags AS t WHERE t.note_path = n.path AND lower(t.tag) IN ({placeholders}))",
            [str(item) for item in items],
        )
    raise InvalidQueryError(f"operador '{op}' não suportado para 'tags'")


def _compile_pseudo_scalar(
    prop: str, op: str, value: Any
) -> tuple[str, list[Any]]:
    col_map = {
        "title": "n.title",
        "path": "n.path",
        "folder": _folder_expr(),
        "updated": "n.updated_at",
    }
    col = col_map[prop]

    if op == "is_empty":
        return f"({col} IS NULL OR {col} = '')", []
    if op == "is_not_empty":
        return f"({col} IS NOT NULL AND {col} != '')", []
    if op == "eq":
        if prop == "updated":
            return f"{col} = ?", [float(value)]
        return f"lower({col}) = lower(?)", [str(value)]
    if op == "neq":
        if prop == "updated":
            return f"({col} IS NULL OR {col} != ?)", [float(value)]
        return f"({col} IS NULL OR lower({col}) != lower(?))", [str(value)]
    if op == "contains":
        pattern = f"%{_escape_like(str(value))}%"
        return f"lower(CAST({col} AS TEXT)) LIKE lower(?) ESCAPE '\\'", [pattern]
    if op == "not_contains":
        pattern = f"%{_escape_like(str(value))}%"
        return (
            f"({col} IS NULL OR lower(CAST({col} AS TEXT)) NOT LIKE lower(?) ESCAPE '\\')",
            [pattern],
        )
    if op == "in":
        items = value if isinstance(value, list) else [value]
        if not items:
            return "0 = 1", []
        if prop == "updated":
            placeholders = ", ".join("?" for _ in items)
            return f"{col} IN ({placeholders})", [float(item) for item in items]
        placeholders = ", ".join("lower(?)" for _ in items)
        return f"lower({col}) IN ({placeholders})", [str(item) for item in items]

    cmp_ops = {"gt": ">", "gte": ">=", "lt": "<", "lte": "<=", "before": "<", "after": ">"}
    sql_op = cmp_ops[op]
    if prop == "updated":
        try:
            num = float(value)
        except (TypeError, ValueError) as exc:
            raise InvalidQueryError("valor numérico inválido para 'updated'") from exc
        return f"{col} {sql_op} ?", [num]
    return f"{col} {sql_op} ?", [str(value)]


def _compile_user_prop(
    prop: str, op: str, value: Any, type_hint: str | None
) -> tuple[str, list[Any]]:
    if op == "is_empty":
        return (
            "NOT EXISTS ("
            "SELECT 1 FROM props AS p "
            "WHERE p.note_path = n.path AND p.key = ? "
            "AND p.value_json IS NOT NULL AND p.value_json != 'null' "
            "AND p.value_json != '\"\"' AND p.value_json != '[]'"
            ")",
            [prop],
        )
    if op == "is_not_empty":
        return (
            "EXISTS ("
            "SELECT 1 FROM props AS p "
            "WHERE p.note_path = n.path AND p.key = ? "
            "AND p.value_json IS NOT NULL AND p.value_json != 'null' "
            "AND p.value_json != '\"\"' AND p.value_json != '[]'"
            ")",
            [prop],
        )

    if op == "eq":
        if isinstance(value, bool) or type_hint == "checkbox":
            flag = 1.0 if value in (True, "true", "sim", "yes", 1, "1") else 0.0
            return (
                "EXISTS (SELECT 1 FROM props AS p WHERE p.note_path = n.path AND p.key = ? AND p.value_num = ?)",
                [prop, flag],
            )
        if type_hint == "number" or (
            isinstance(value, (int, float)) and not isinstance(value, bool)
        ):
            try:
                num = float(value)
            except (TypeError, ValueError):
                return "0 = 1", []
            return (
                "EXISTS (SELECT 1 FROM props AS p WHERE p.note_path = n.path AND p.key = ? AND p.value_num = ?)",
                [prop, num],
            )
        if type_hint == "date":
            return (
                "EXISTS (SELECT 1 FROM props AS p WHERE p.note_path = n.path AND p.key = ? AND p.value_date = ?)",
                [prop, str(value)],
            )
        return (
            "EXISTS (SELECT 1 FROM props AS p WHERE p.note_path = n.path AND p.key = ? AND lower(p.value_text) = lower(?))",
            [prop, str(value)],
        )

    if op == "neq":
        eq_sql, eq_params = _compile_user_prop(prop, "eq", value, type_hint)
        return f"NOT ({eq_sql})", eq_params

    if op == "contains":
        pattern = f"%{_escape_like(str(value))}%"
        return (
            "EXISTS (SELECT 1 FROM props AS p WHERE p.note_path = n.path AND p.key = ? "
            "AND lower(COALESCE(p.value_text, p.value_json, '')) LIKE lower(?) ESCAPE '\\')",
            [prop, pattern],
        )

    if op == "not_contains":
        pattern = f"%{_escape_like(str(value))}%"
        return (
            "NOT EXISTS (SELECT 1 FROM props AS p WHERE p.note_path = n.path AND p.key = ? "
            "AND lower(COALESCE(p.value_text, p.value_json, '')) LIKE lower(?) ESCAPE '\\')",
            [prop, pattern],
        )

    if op == "in":
        items = value if isinstance(value, list) else [value]
        if not items:
            return "0 = 1", []
        placeholders = ", ".join("lower(?)" for _ in items)
        return (
            "EXISTS (SELECT 1 FROM props AS p WHERE p.note_path = n.path AND p.key = ? "
            f"AND lower(p.value_text) IN ({placeholders}))",
            [prop, *[str(item) for item in items]],
        )

    if op in {"gt", "gte", "lt", "lte"}:
        sql_op = {"gt": ">", "gte": ">=", "lt": "<", "lte": "<="}[op]
        if type_hint == "date":
            return (
                f"EXISTS (SELECT 1 FROM props AS p WHERE p.note_path = n.path AND p.key = ? AND p.value_date IS NOT NULL AND p.value_date {sql_op} ?)",
                [prop, str(value)],
            )
        try:
            num = float(value)
        except (TypeError, ValueError) as exc:
            raise InvalidQueryError(
                f"valor numérico inválido para '{prop}'"
            ) from exc
        return (
            f"EXISTS (SELECT 1 FROM props AS p WHERE p.note_path = n.path AND p.key = ? AND p.value_num IS NOT NULL AND p.value_num {sql_op} ?)",
            [prop, num],
        )

    if op in {"before", "after"}:
        sql_op = "<" if op == "before" else ">"
        return (
            f"EXISTS (SELECT 1 FROM props AS p WHERE p.note_path = n.path AND p.key = ? AND p.value_date IS NOT NULL AND p.value_date {sql_op} ?)",
            [prop, str(value)],
        )

    raise InvalidQueryError(f"operador não suportado: {op!r}")


def compile_filter(
    node: Mapping[str, Any] | None,
    defn: DatabaseDefinition,
) -> tuple[str | None, list[Any]]:
    """Compila uma árvore de filtro em SQL 100% parametrizado."""
    if not node:
        return None, []
    counter = [0]

    def _walk(cur: Any, depth: int) -> tuple[str | None, list[Any]]:
        if depth > MAX_FILTER_DEPTH:
            raise InvalidQueryError(
                f"filtro excede profundidade máxima ({MAX_FILTER_DEPTH})"
            )
        if not isinstance(cur, Mapping):
            raise InvalidQueryError("nó de filtro deve ser um objeto")
        counter[0] += 1
        if counter[0] > MAX_FILTER_NODES:
            raise InvalidQueryError(
                f"filtro excede número máximo de nós ({MAX_FILTER_NODES})"
            )
        if not cur:
            return None, []

        if "and" in cur:
            children = cur["and"]
            if not isinstance(children, list):
                raise InvalidQueryError("'and' deve ser uma lista")
            parts: list[str] = []
            params: list[Any] = []
            for child in children:
                sql, p = _walk(child, depth + 1)
                if sql:
                    parts.append(f"({sql})")
                    params.extend(p)
            return (" AND ".join(parts), params) if parts else (None, [])

        if "or" in cur:
            children = cur["or"]
            if not isinstance(children, list):
                raise InvalidQueryError("'or' deve ser uma lista")
            parts = []
            params = []
            for child in children:
                sql, p = _walk(child, depth + 1)
                if sql:
                    parts.append(f"({sql})")
                    params.extend(p)
            return (" OR ".join(parts), params) if parts else (None, [])

        if "prop" in cur and "op" in cur:
            return _compile_leaf(cur, defn)

        raise InvalidQueryError("nó de filtro inválido (esperado and, or ou prop/op)")

    return _walk(node, 1)


def _compile_source_conditions(
    defn: DatabaseDefinition,
) -> tuple[list[str], list[Any]]:
    clauses: list[str] = []
    params: list[Any] = []

    prefix = _normalize_folder_prefix(defn.source.folder)
    if prefix is not None:
        clauses.append("n.path LIKE ? ESCAPE '\\'")
        params.append(f"{_escape_like(prefix)}%")

    where = defn.source.where or {}
    for key, val in where.items():
        if key == "tag":
            tags = val if isinstance(val, list) else [val]
            for tag in tags:
                clauses.append(
                    "EXISTS (SELECT 1 FROM tags AS t WHERE t.note_path = n.path AND lower(t.tag) = lower(?))"
                )
                params.append(str(tag))
        elif key in {"and", "or", "prop"}:
            sql, p = compile_filter(where, defn)
            if sql:
                clauses.append(f"({sql})")
                params.extend(p)
            break
        else:
            sql, p = _compile_leaf({"prop": key, "op": "eq", "value": val}, defn)
            clauses.append(f"({sql})")
            params.extend(p)

    return clauses, params


def _compile_order_by(
    sort_rules: Sequence[Mapping[str, Any]],
    defn: DatabaseDefinition,
) -> tuple[str, list[Any]]:
    if len(sort_rules) > MAX_SORT_RULES:
        raise InvalidQueryError(
            f"ordenação excede o limite de {MAX_SORT_RULES} regras"
        )
    parts: list[str] = []
    params: list[Any] = []
    for rule in sort_rules:
        prop = _validate_prop_name(rule.get("prop"))
        direction = rule.get("dir", "asc")
        if not isinstance(direction, str) or direction not in ALLOWED_SORT_DIRS:
            raise InvalidQueryError(f"direção de ordenação inválida: {direction!r}")
        sql_dir = "ASC" if direction == "asc" else "DESC"

        if prop == "title":
            parts.append(f"lower(n.title) {sql_dir}")
        elif prop == "path":
            parts.append(f"n.path {sql_dir}")
        elif prop == "folder":
            parts.append(f"{_folder_expr()} {sql_dir}")
        elif prop == "updated":
            parts.append(f"n.updated_at {sql_dir}")
        else:
            type_hint = _prop_type_hint(defn, prop)
            if type_hint == "number" or type_hint == "checkbox":
                expr = "(SELECT p.value_num FROM props AS p WHERE p.note_path = n.path AND p.key = ?)"
            elif type_hint == "date":
                expr = "(SELECT p.value_date FROM props AS p WHERE p.note_path = n.path AND p.key = ?)"
            else:
                expr = "(SELECT lower(p.value_text) FROM props AS p WHERE p.note_path = n.path AND p.key = ?)"
            # Valores vazios/inválidos ficam sempre no fim.
            parts.append(f"CASE WHEN {expr} IS NULL THEN 1 ELSE 0 END ASC")
            params.append(prop)
            parts.append(f"{expr} {sql_dir}")
            params.append(prop)

    parts.append("n.path ASC")
    return ", ".join(parts), params


def _find_view(
    defn: DatabaseDefinition, view_id: str | None
) -> ViewDefinition | None:
    if not view_id:
        return None
    for view in defn.views:
        if view.id == view_id:
            return view
    return None


def _read_version_safe(vault: Path, rel_path: str) -> str:
    file_path = vault / rel_path
    try:
        return compute_version(file_path.read_bytes())
    except OSError:
        return ""


def _hydrate_rows(
    conn: sqlite3.Connection,
    vault: Path,
    note_rows: list[sqlite3.Row],
    defn: DatabaseDefinition,
) -> list[dict[str, Any]]:
    if not note_rows:
        return []
    paths = [row["path"] for row in note_rows]
    placeholders = ", ".join("?" for _ in paths)

    tags_by_path: dict[str, list[str]] = {p: [] for p in paths}
    for row in conn.execute(
        f"SELECT note_path, tag FROM tags WHERE note_path IN ({placeholders}) ORDER BY tag",
        paths,
    ):
        tags_by_path[row["note_path"]].append(row["tag"])

    raw_props_by_path: dict[str, dict[str, Any]] = {p: {} for p in paths}
    for row in conn.execute(
        f"SELECT note_path, key, value_json FROM props WHERE note_path IN ({placeholders})",
        paths,
    ):
        val = None
        if row["value_json"] is not None:
            try:
                val = json.loads(row["value_json"])
            except (TypeError, json.JSONDecodeError):
                val = row["value_json"]
        raw_props_by_path[row["note_path"]][row["key"]] = val

    result: list[dict[str, Any]] = []
    for row in note_rows:
        path = row["path"]
        raw_props = raw_props_by_path[path]
        typed_props: dict[str, dict[str, Any]] = {}

        # Propriedades declaradas na database (sempre presentes, mesmo vazias).
        for key, prop_def in defn.properties.items():
            raw_val = raw_props.get(key)
            typed_props[key] = coerce_prop_value(
                raw_val,
                declared_type=prop_def.type,
                options=prop_def.options or None,
            )

        # Demais propriedades da nota (tipo inferido).
        for key, raw_val in raw_props.items():
            if key not in typed_props:
                typed_props[key] = coerce_prop_value(raw_val)

        folder = path.rsplit("/", 1)[0] + "/" if "/" in path else ""
        typed_props["title"] = {"value": row["title"], "type": "text", "valid": True}
        typed_props["path"] = {"value": path, "type": "text", "valid": True}
        typed_props["folder"] = {"value": folder, "type": "text", "valid": True}
        typed_props["tags"] = {
            "value": tags_by_path[path],
            "type": "list",
            "valid": True,
        }
        typed_props["updated"] = {
            "value": row["updated_at"],
            "type": "number",
            "valid": True,
        }

        result.append(
            {
                "path": path,
                "title": row["title"],
                "version": _read_version_safe(vault, path),
                "props": typed_props,
            }
        )
    return result


def _build_board_groups(
    rows: list[dict[str, Any]],
    defn: DatabaseDefinition,
    group_by: str,
) -> list[dict[str, Any]]:
    prop_def = defn.properties.get(group_by)
    options = prop_def.options if prop_def is not None else []
    buckets: dict[str, list[dict[str, Any]]] = {opt: [] for opt in options}
    buckets[EMPTY_GROUP_KEY] = []

    for row in rows:
        cell = row["props"].get(group_by)
        value = cell["value"] if cell else None
        valid = cell["valid"] if cell else True
        if valid and isinstance(value, str) and value in buckets:
            buckets[value].append(row)
        elif valid and isinstance(value, str) and not options:
            buckets.setdefault(value, []).append(row)
        else:
            buckets[EMPTY_GROUP_KEY].append(row)

    groups: list[dict[str, Any]] = []
    for key, items in buckets.items():
        if key == EMPTY_GROUP_KEY:
            continue
        groups.append({"key": key, "label": key, "count": len(items), "rows": items})
    empty_items = buckets[EMPTY_GROUP_KEY]
    groups.append(
        {
            "key": EMPTY_GROUP_KEY,
            "label": "Sem valor",
            "count": len(empty_items),
            "rows": empty_items,
        }
    )
    return groups


def query_database_rows(
    conn: sqlite3.Connection,
    vault: Path,
    defn: DatabaseDefinition,
    *,
    view_id: str | None = None,
    limit: int = 100,
    offset: int = 0,
    extra_filter: Mapping[str, Any] | None = None,
    extra_sort: Sequence[Mapping[str, Any]] | None = None,
) -> dict[str, Any]:
    if limit < 1 or limit > MAX_LIMIT:
        raise InvalidQueryError(f"limit deve estar entre 1 e {MAX_LIMIT}")
    if offset < 0:
        raise InvalidQueryError("offset não pode ser negativo")

    view = _find_view(defn, view_id)
    clauses, params = _compile_source_conditions(defn)

    active_filter = extra_filter if extra_filter is not None else (view.filter if view else None)
    if active_filter:
        f_sql, f_params = compile_filter(active_filter, defn)
        if f_sql:
            clauses.append(f"({f_sql})")
            params.extend(f_params)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    total = conn.execute(
        f"SELECT COUNT(*) FROM notes AS n {where_sql}",
        params,
    ).fetchone()[0]

    sort_rules: list[Mapping[str, Any]]
    if extra_sort is not None:
        sort_rules = list(extra_sort)
    elif view and view.sort:
        sort_rules = [rule.model_dump() for rule in view.sort]
    else:
        sort_rules = []

    order_sql, order_params = _compile_order_by(sort_rules, defn)

    note_rows = conn.execute(
        f"SELECT n.path, n.title, n.updated_at FROM notes AS n {where_sql} "
        f"ORDER BY {order_sql} LIMIT ? OFFSET ?",
        [*params, *order_params, limit, offset],
    ).fetchall()

    rows = _hydrate_rows(conn, Path(vault).resolve(), note_rows, defn)
    groups = None
    if view is not None and view.type == "board" and view.group_by:
        groups = _build_board_groups(rows, defn, view.group_by)

    return {"rows": rows, "total": total, "groups": groups}
