import sqlite3
from dataclasses import dataclass

UNRESOLVED_PREFIX = "unresolved:"


@dataclass(frozen=True)
class ResolvedLink:
    """Link cru do índice com o caminho da nota resolvida (ou None)."""

    source: str
    target: str
    target_path: str | None


def _normalize_target(target: str) -> str:
    # O alvo pode vir como [[Nota.md]]; a extensão não faz parte da identidade.
    normalized = target.strip()
    if normalized.lower().endswith(".md"):
        normalized = normalized[:-3]
    return normalized


def _build_index(rows: list[sqlite3.Row]) -> tuple[dict[str, list[str]], dict[str, list[str]]]:
    # by_stem: stem em minúsculas -> paths. by_suffix: cada sufixo de path em
    # minúsculas -> paths; permite casar [[pasta/Nota]] sem varredura por link.
    by_stem: dict[str, list[str]] = {}
    by_suffix: dict[str, list[str]] = {}
    for row in rows:
        path = row["path"]
        by_stem.setdefault(row["stem"].lower(), []).append(path)
        parts = path.lower().split("/")
        for start in range(len(parts)):
            suffix = "/".join(parts[start:])
            by_suffix.setdefault(suffix, []).append(path)
    return by_stem, by_suffix


def _resolve_target(
    normalized: str,
    by_stem: dict[str, list[str]],
    by_suffix: dict[str, list[str]],
) -> str | None:
    if not normalized:
        return None
    lowered = normalized.lower()
    if "/" in normalized:
        # Alvo com caminho casa por sufixo do path (ex.: pasta/Nota -> .../pasta/Nota.md).
        candidates = by_suffix.get(lowered + ".md")
    else:
        candidates = by_stem.get(lowered)
    if not candidates:
        return None
    # Empate determinístico: caminho mais curto e depois ordem alfabética.
    return min(candidates, key=lambda path: (len(path), path))


def build_target_resolver(conn: sqlite3.Connection):
    """Retorna um resolvedor alvo -> path usando a mesma regra determinística."""
    notes = conn.execute("SELECT path, stem FROM notes ORDER BY path").fetchall()
    by_stem, by_suffix = _build_index(notes)

    def resolve(target: str) -> str | None:
        return _resolve_target(_normalize_target(target), by_stem, by_suffix)

    return resolve


def resolve_links(conn: sqlite3.Connection) -> list[ResolvedLink]:
    """Carrega notas e links em lote e resolve cada alvo para uma nota atual."""
    notes = conn.execute("SELECT path, stem FROM notes ORDER BY path").fetchall()
    links = conn.execute(
        "SELECT source_path, target FROM links ORDER BY source_path, target"
    ).fetchall()
    by_stem, by_suffix = _build_index(notes)
    return [
        ResolvedLink(
            source=row["source_path"],
            target=row["target"],
            target_path=_resolve_target(
                _normalize_target(row["target"]), by_stem, by_suffix
            ),
        )
        for row in links
    ]


def _load_tags(conn: sqlite3.Connection) -> dict[str, list[str]]:
    tags: dict[str, list[str]] = {}
    for row in conn.execute("SELECT note_path, tag FROM tags ORDER BY note_path, tag"):
        tags.setdefault(row["note_path"], []).append(row["tag"])
    return tags


def _in_folder(path: str, folder_prefix: str) -> bool:
    if not folder_prefix:
        return True
    # Fronteira de pasta: "sub" casa "sub/a.md", não "submarino.md".
    return path == folder_prefix or path.startswith(folder_prefix + "/")


def build_graph(
    conn: sqlite3.Connection,
    tag: str | None = None,
    folder: str | None = None,
    include_unresolved: bool = False,
    include_orphans: bool = True,
    max_nodes: int = 2000,
) -> dict:
    notes = conn.execute("SELECT path, title FROM notes ORDER BY path").fetchall()
    tags_by_note = _load_tags(conn)
    resolved = resolve_links(conn)
    folder_prefix = folder.strip("/") if folder else ""
    has_filter = tag is not None or bool(folder_prefix)

    nodes: dict[str, dict] = {}
    for row in notes:
        path = row["path"]
        if tag is not None and tag not in tags_by_note.get(path, []):
            continue
        if not _in_folder(path, folder_prefix):
            continue
        nodes[path] = {
            "id": path,
            "title": row["title"],
            "tags": tags_by_note.get(path, []),
            "degree": 0,
            "resolved": True,
        }

    edges: set[tuple[str, str]] = set()
    for link in resolved:
        source = link.source
        if source not in nodes:
            continue
        if link.target_path is None:
            # Nós não resolvidos não têm tag nem path, então somem sob filtros.
            if not include_unresolved or has_filter:
                continue
            node_id = UNRESOLVED_PREFIX + link.target.strip().lower()
            nodes.setdefault(
                node_id,
                {
                    "id": node_id,
                    "title": link.target,
                    "tags": [],
                    "degree": 0,
                    "resolved": False,
                },
            )
            edges.add((source, node_id))
            continue
        target = link.target_path
        if target == source or target not in nodes:
            continue
        edges.add((source, target))

    for source, target in edges:
        nodes[source]["degree"] += 1
        nodes[target]["degree"] += 1

    if not include_orphans:
        nodes = {node_id: node for node_id, node in nodes.items() if node["degree"] > 0}
        edges = {(s, t) for s, t in edges if s in nodes and t in nodes}

    truncated = False
    if len(nodes) > max_nodes:
        # Mantém os de maior degree (antes do corte); desempate estável por id.
        kept = sorted(nodes.values(), key=lambda node: (-node["degree"], node["id"]))[
            :max_nodes
        ]
        nodes = {node["id"]: node for node in kept}
        edges = {(s, t) for s, t in edges if s in nodes and t in nodes}
        truncated = True

    return {
        "nodes": [nodes[node_id] for node_id in sorted(nodes)],
        "edges": [{"source": s, "target": t} for s, t in sorted(edges)],
        "truncated": truncated,
    }


def build_local_graph(conn: sqlite3.Connection, start: str, depth: int) -> dict:
    notes = conn.execute("SELECT path, title FROM notes ORDER BY path").fetchall()
    titles = {row["path"]: row["title"] for row in notes}
    tags_by_note = _load_tags(conn)
    resolved = resolve_links(conn)

    # Arestas não direcionadas para o BFS; as arestas devolvidas mantêm a direção.
    adjacency: dict[str, set[str]] = {}
    all_edges: set[tuple[str, str]] = set()
    for link in resolved:
        if link.target_path is None or link.target_path == link.source:
            continue
        source, target = link.source, link.target_path
        adjacency.setdefault(source, set()).add(target)
        adjacency.setdefault(target, set()).add(source)
        all_edges.add((source, target))

    visited = {start}
    frontier = {start}
    for _ in range(depth):
        next_frontier: set[str] = set()
        for node in frontier:
            next_frontier |= adjacency.get(node, set())
        next_frontier -= visited
        if not next_frontier:
            break
        visited |= next_frontier
        frontier = next_frontier

    # Subgrafo induzido: só arestas com as duas pontas no conjunto visitado.
    edges = {
        (source, target)
        for source, target in all_edges
        if source in visited and target in visited
    }
    degree = {node_id: 0 for node_id in visited}
    for source, target in edges:
        degree[source] += 1
        degree[target] += 1

    nodes = [
        {
            "id": path,
            "title": titles[path],
            "tags": tags_by_note.get(path, []),
            "degree": degree[path],
            "resolved": True,
        }
        for path in sorted(visited)
    ]
    return {
        "nodes": nodes,
        "edges": [{"source": s, "target": t} for s, t in sorted(edges)],
        "truncated": False,
    }
