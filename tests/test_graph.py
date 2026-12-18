import pytest
from fastapi.testclient import TestClient

from app.core import graph
from app.core.db import get_conn, init_schema
from app.core.indexer import index_vault
from app.main import create_app
from app.services import notes


def make_conn(tmp_path):
    conn = get_conn(tmp_path / "index.db")
    init_schema(conn)
    return conn


def write_note(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def resolve_map(conn):
    return {
        (link.source, link.target): link.target_path
        for link in graph.resolve_links(conn)
    }


def test_resolve_path_and_md_targets(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "sub" / "Nota.md", "# Nota\n")
    write_note(vault / "sub" / "Outra.md", "# Outra\n")
    write_note(
        vault / "fonte.md",
        "[[sub/Nota]] [[sub/Nota|alias]] [[sub/Outra.md#seção]] [[Outra]]\n",
    )
    conn = make_conn(tmp_path)
    index_vault(conn, vault)

    resolved = resolve_map(conn)

    assert resolved[("fonte.md", "sub/Nota")] == "sub/Nota.md"
    assert resolved[("fonte.md", "sub/Outra.md")] == "sub/Outra.md"
    assert resolved[("fonte.md", "Outra")] == "sub/Outra.md"


def test_resolve_links_is_case_insensitive(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "Obsidian.md", "# Obsidian\n")
    write_note(vault / "fonte.md", "[[obsidian]]\n")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)

    assert resolve_map(conn)[("fonte.md", "obsidian")] == "Obsidian.md"


def test_ambiguous_stems_pick_shortest_then_alphabetical(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "b" / "Nota.md", "# B\n")
    write_note(vault / "a" / "Nota.md", "# A\n")
    write_note(vault / "zz" / "Nota.md", "# ZZ\n")
    write_note(vault / "fonte.md", "[[Nota]]\n")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)

    assert resolve_map(conn)[("fonte.md", "Nota")] == "a/Nota.md"


def test_adding_shorter_stem_changes_other_note_resolution(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "a" / "Nota.md", "# A\n")
    write_note(vault / "fonte.md", "[[Nota]]\n")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)
    assert resolve_map(conn)[("fonte.md", "Nota")] == "a/Nota.md"

    write_note(vault / "Nota.md", "# Raiz\n")
    index_vault(conn, vault)

    assert resolve_map(conn)[("fonte.md", "Nota")] == "Nota.md"


def test_removing_shorter_stem_changes_other_note_resolution(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "Nota.md", "# Raiz\n")
    write_note(vault / "a" / "Nota.md", "# A\n")
    write_note(vault / "fonte.md", "[[Nota]]\n")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)
    assert resolve_map(conn)[("fonte.md", "Nota")] == "Nota.md"

    (vault / "Nota.md").unlink()
    index_vault(conn, vault)

    assert resolve_map(conn)[("fonte.md", "Nota")] == "a/Nota.md"


def test_renaming_note_changes_resolution_of_other_note(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "a" / "Nota.md", "# A\n")
    write_note(vault / "b" / "Nota.md", "# B\n")
    write_note(vault / "fonte.md", "[[Nota]]\n")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)
    assert resolve_map(conn)[("fonte.md", "Nota")] == "a/Nota.md"

    (vault / "a" / "Nota.md").rename(vault / "a" / "Outra.md")
    index_vault(conn, vault)

    assert resolve_map(conn)[("fonte.md", "Nota")] == "b/Nota.md"


def test_path_target_becomes_unresolved_after_rename(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "sub" / "Nota.md", "# Nota\n")
    write_note(vault / "fonte.md", "[[sub/Nota]]\n")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)
    assert resolve_map(conn)[("fonte.md", "sub/Nota")] == "sub/Nota.md"

    (vault / "sub" / "Nota.md").rename(vault / "sub" / "Renomeada.md")
    index_vault(conn, vault)

    assert resolve_map(conn)[("fonte.md", "sub/Nota")] is None


def test_backlinks_resolve_path_and_md_targets(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "sub" / "Nota.md", "[[Nota]]\n")
    write_note(vault / "fonte.md", "[[sub/Nota]] e [[sub/Nota.md]]\n")
    write_note(vault / "alias.md", "[[sub/Nota|apelido]]\n")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)

    backlinks = notes.get_backlinks(conn, vault, "sub/Nota.md")

    assert [row["path"] for row in backlinks] == ["alias.md", "fonte.md"]


def test_orphan_nodes_can_be_included_or_excluded(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "a.md", "[[b]]\n")
    write_note(vault / "b.md", "# B\n")
    write_note(vault / "orfa.md", "# Orfa\n")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)

    default = graph.build_graph(conn)
    no_orphans = graph.build_graph(conn, include_orphans=False)

    assert "orfa.md" in {node["id"] for node in default["nodes"]}
    assert "orfa.md" not in {node["id"] for node in no_orphans["nodes"]}
    orphan = next(node for node in default["nodes"] if node["id"] == "orfa.md")
    assert orphan["degree"] == 0


def test_duplicate_links_produce_single_edge(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "a.md", "[[b]] e [[B]]\n")
    write_note(vault / "b.md", "# B\n")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)

    result = graph.build_graph(conn)

    assert result["edges"] == [{"source": "a.md", "target": "b.md"}]


def test_self_links_are_ignored(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "a.md", "[[a]]\n")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)

    result = graph.build_graph(conn)

    assert result["edges"] == []
    assert result["nodes"] == [
        {"id": "a.md", "title": "a", "tags": [], "degree": 0, "resolved": True}
    ]


def test_unresolved_nodes_only_with_flag(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "a.md", "[[Fantasma]]\n")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)

    without = graph.build_graph(conn)
    with_unresolved = graph.build_graph(conn, include_unresolved=True)

    assert [node["id"] for node in without["nodes"]] == ["a.md"]
    assert without["edges"] == []

    nodes = {node["id"]: node for node in with_unresolved["nodes"]}
    assert nodes["unresolved:fantasma"] == {
        "id": "unresolved:fantasma",
        "title": "Fantasma",
        "tags": [],
        "degree": 1,
        "resolved": False,
    }
    assert with_unresolved["edges"] == [
        {"source": "a.md", "target": "unresolved:fantasma"}
    ]


def test_tag_and_folder_filters(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "sub" / "a.md", "---\ntags: [dev]\n---\n[[b]]\n")
    write_note(vault / "b.md", "---\ntags: [outro]\n---\n[[a]] e [[c]]\n")
    write_note(vault / "submarino.md", "---\ntags: [dev]\n---\n[[a]]\n")
    write_note(vault / "c.md", "# C\n")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)

    by_tag = graph.build_graph(conn, tag="dev")
    assert {node["id"] for node in by_tag["nodes"]} == {"sub/a.md", "submarino.md"}
    assert by_tag["edges"] == [{"source": "submarino.md", "target": "sub/a.md"}]

    by_folder = graph.build_graph(conn, folder="sub")
    assert {node["id"] for node in by_folder["nodes"]} == {"sub/a.md"}
    assert by_folder["edges"] == []

    # "sub" não casa "submarino.md" (fronteira de pasta).
    assert {node["id"] for node in by_folder["nodes"]} != {
        "sub/a.md",
        "submarino.md",
    }


def test_unresolved_nodes_do_not_appear_with_filters(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "a.md", "---\ntags: [dev]\n---\n[[Fantasma]]\n")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)

    result = graph.build_graph(
        conn, tag="dev", include_unresolved=True, include_orphans=True
    )

    assert [node["id"] for node in result["nodes"]] == ["a.md"]
    assert result["edges"] == []


def test_degrees_count_incoming_and_outgoing(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "a.md", "[[b]]\n")
    write_note(vault / "b.md", "# B\n")
    write_note(vault / "c.md", "[[b]]\n")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)

    degrees = {node["id"]: node["degree"] for node in graph.build_graph(conn)["nodes"]}

    assert degrees == {"a.md": 1, "b.md": 2, "c.md": 1}


def test_truncation_keeps_highest_degree_and_sets_flag(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "centro.md", "[[l1]] [[l2]] [[l3]]\n")
    write_note(vault / "l1.md", "# L1\n")
    write_note(vault / "l2.md", "# L2\n")
    write_note(vault / "l3.md", "# L3\n")
    write_note(vault / "orfa.md", "# Orfa\n")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)

    result = graph.build_graph(conn, max_nodes=2)

    assert result["truncated"] is True
    assert [node["id"] for node in result["nodes"]] == ["centro.md", "l1.md"]
    assert result["nodes"][0]["degree"] == 3
    assert result["edges"] == [{"source": "centro.md", "target": "l1.md"}]


def test_graph_is_not_truncated_under_limit(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "a.md", "# A\n")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)

    assert graph.build_graph(conn, max_nodes=2)["truncated"] is False


def test_local_graph_bfs_depth_and_undirected_traversal(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "a.md", "[[b]] [[c]]\n")
    write_note(vault / "b.md", "[[c]]\n")
    write_note(vault / "c.md", "[[d]]\n")
    write_note(vault / "d.md", "# D\n")
    write_note(vault / "fora.md", "# Fora\n")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)

    depth1 = graph.build_local_graph(conn, "a.md", 1)
    assert {node["id"] for node in depth1["nodes"]} == {"a.md", "b.md", "c.md"}
    assert depth1["edges"] == [
        {"source": "a.md", "target": "b.md"},
        {"source": "a.md", "target": "c.md"},
        {"source": "b.md", "target": "c.md"},
    ]
    assert depth1["truncated"] is False

    depth2 = graph.build_local_graph(conn, "a.md", 2)
    assert {node["id"] for node in depth2["nodes"]} == {
        "a.md",
        "b.md",
        "c.md",
        "d.md",
    }

    # A partir de d, a aresta c -> d é seguida ao contrário.
    from_d = graph.build_local_graph(conn, "d.md", 1)
    assert {node["id"] for node in from_d["nodes"]} == {"c.md", "d.md"}


def test_local_graph_degree_is_measured_in_subgraph(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "a.md", "[[b]]\n")
    write_note(vault / "b.md", "[[c]]\n")
    write_note(vault / "c.md", "# C\n")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)

    result = graph.build_local_graph(conn, "a.md", 1)

    degrees = {node["id"]: node["degree"] for node in result["nodes"]}
    assert degrees == {"a.md": 1, "b.md": 1}


def test_graph_queries_are_batched_without_n_plus_one(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    total = 10
    for i in range(total):
        target = f"n{(i + 1) % total}"
        write_note(vault / f"n{i}.md", f"[[{target}]]\n")
    conn = make_conn(tmp_path)
    index_vault(conn, vault)

    statements: list[str] = []
    conn.set_trace_callback(statements.append)
    graph.build_graph(conn)
    assert len(statements) <= 4  # notes, tags e links (2), sem N+1
    statements.clear()
    graph.build_local_graph(conn, "n0.md", 2)
    conn.set_trace_callback(None)
    assert len(statements) <= 4


@pytest.fixture
def graph_client(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    write_note(vault / "a.md", "---\ntags: [dev]\n---\n[[b]] e [[FANTASMA]]\n")
    write_note(vault / "b.md", "---\ntags: [dev]\n---\n[[c]]\n")
    write_note(vault / "c.md", "---\ntags: [outro]\n---\n# C\n")
    write_note(vault / "sub" / "d.md", "---\ntags: [dev]\n---\n[[a]]\n")
    write_note(vault / "orfa.md", "# Orfa\n")
    db_path = tmp_path / "index.db"
    conn = get_conn(db_path)
    init_schema(conn)
    index_vault(conn, vault)
    conn.close()

    app = create_app(vault_path=vault, db_path=db_path, start_watcher=False)
    with TestClient(app, base_url="http://127.0.0.1") as test_client:
        yield test_client


def test_graph_endpoint_shape_and_defaults(graph_client):
    response = graph_client.get("/graph")

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"nodes", "edges", "truncated"}
    assert body["truncated"] is False
    ids = [node["id"] for node in body["nodes"]]
    assert ids == ["a.md", "b.md", "c.md", "orfa.md", "sub/d.md"]
    assert "unresolved:fantasma" not in ids
    assert body["edges"] == [
        {"source": "a.md", "target": "b.md"},
        {"source": "b.md", "target": "c.md"},
        {"source": "sub/d.md", "target": "a.md"},
    ]
    node = next(item for item in body["nodes"] if item["id"] == "a.md")
    assert node == {
        "id": "a.md",
        "title": "a",
        "tags": ["dev"],
        "degree": 2,
        "resolved": True,
    }


def test_graph_endpoint_include_unresolved_and_orphans(graph_client):
    body = graph_client.get(
        "/graph", params={"include_unresolved": "true"}
    ).json()
    nodes = {node["id"]: node for node in body["nodes"]}
    assert nodes["unresolved:fantasma"] == {
        "id": "unresolved:fantasma",
        "title": "FANTASMA",
        "tags": [],
        "degree": 1,
        "resolved": False,
    }

    body = graph_client.get("/graph", params={"include_orphans": "false"}).json()
    assert "orfa.md" not in {node["id"] for node in body["nodes"]}


def test_graph_endpoint_filters(graph_client):
    by_tag = graph_client.get("/graph", params={"tag": "dev"}).json()
    assert {node["id"] for node in by_tag["nodes"]} == {"a.md", "b.md", "sub/d.md"}
    assert by_tag["edges"] == [
        {"source": "a.md", "target": "b.md"},
        {"source": "sub/d.md", "target": "a.md"},
    ]

    by_folder = graph_client.get("/graph", params={"folder": "sub"}).json()
    assert [node["id"] for node in by_folder["nodes"]] == ["sub/d.md"]
    assert by_folder["edges"] == []

    filtered_unresolved = graph_client.get(
        "/graph", params={"tag": "dev", "include_unresolved": "true"}
    ).json()
    assert "unresolved:fantasma" not in {
        node["id"] for node in filtered_unresolved["nodes"]
    }


def test_graph_endpoint_truncates_and_validates(graph_client):
    body = graph_client.get("/graph", params={"max_nodes": 1}).json()
    assert body["truncated"] is True
    assert len(body["nodes"]) == 1
    assert body["nodes"][0]["degree"] == 2

    assert graph_client.get("/graph", params={"max_nodes": 10001}).status_code == 422


def test_graph_local_endpoint_depth_and_depth_validation(graph_client):
    depth1 = graph_client.get(
        "/graph/local", params={"path": "a.md", "depth": 1}
    ).json()
    assert {node["id"] for node in depth1["nodes"]} == {
        "a.md",
        "b.md",
        "sub/d.md",
    }
    assert depth1["edges"] == [
        {"source": "a.md", "target": "b.md"},
        {"source": "sub/d.md", "target": "a.md"},
    ]
    assert depth1["truncated"] is False

    depth2 = graph_client.get(
        "/graph/local", params={"path": "a.md", "depth": 2}
    ).json()
    assert {node["id"] for node in depth2["nodes"]} == {
        "a.md",
        "b.md",
        "c.md",
        "sub/d.md",
    }

    assert (
        graph_client.get(
            "/graph/local", params={"path": "a.md", "depth": 4}
        ).status_code
        == 422
    )


def test_graph_local_endpoint_rejects_unsafe_and_missing_path(graph_client):
    assert (
        graph_client.get("/graph/local", params={"path": "../fora.md"}).status_code
        == 400
    )
    assert (
        graph_client.get("/graph/local", params={"path": "nota.txt"}).status_code
        == 400
    )
    assert (
        graph_client.get(
            "/graph/local", params={"path": "nao-existe.md"}
        ).status_code
        == 404
    )
