import pytest
from fastapi.testclient import TestClient

from app.core.db import get_conn, init_schema
from app.core.indexer import index_note, index_vault
from app.core.search import build_match_query, search_notes
from app.main import create_app


def make_conn(tmp_path):
    conn = get_conn(tmp_path / "index.db")
    init_schema(conn)
    return conn


@pytest.fixture
def vault(tmp_path):
    root = tmp_path / "vault"
    root.mkdir()
    (root / "corpo.md").write_text(
        "---\ntags: [dev]\n---\nPython é uma linguagem. reunião de equipe.\n",
        encoding="utf-8",
    )
    (root / "titulo.md").write_text(
        "---\ntitle: Python Guia\ntags: [dev, guia]\n---\ntexto comum sobre notas.\n",
        encoding="utf-8",
    )
    (root / "outra.md").write_text(
        "---\ntags: [python]\n---\nconteudo sem termo.\n",
        encoding="utf-8",
    )
    return root


@pytest.fixture
def indexed(vault, tmp_path):
    conn = make_conn(tmp_path)
    index_vault(conn, vault)
    return conn, vault


@pytest.fixture
def client(vault, tmp_path):
    db_path = tmp_path / "index.db"
    conn = get_conn(db_path)
    init_schema(conn)
    index_vault(conn, vault)
    conn.close()

    app = create_app(vault_path=vault, db_path=db_path, start_watcher=False)
    with TestClient(app, base_url="http://127.0.0.1") as test_client:
        yield test_client


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("reuniao", '"reuniao"*'),
        ("  reuniao   2024 ", '"reuniao" "2024"*'),
        ("reunião", '"reunião"*'),
        ('c++ "x" (a) - :', '"c" "x" "a"*'),
        ("+++", None),
        ("--- ():", None),
        ("", None),
        ("   ", None),
    ],
)
def test_build_match_query(raw, expected):
    assert build_match_query(raw) == expected


def test_search_by_body_and_title(indexed):
    conn, _ = indexed

    hits = search_notes(conn, "python")

    assert [hit["path"] for hit in hits] == ["titulo.md", "corpo.md"]
    assert hits[0]["score"] < hits[1]["score"]  # bm25 é negativo; menor é melhor


def test_search_matches_snippet_in_body(indexed):
    conn, _ = indexed

    hits = search_notes(conn, "linguagem")

    assert [hit["path"] for hit in hits] == ["corpo.md"]
    assert "linguagem" in hits[0]["snippet"]


def test_search_ignores_accents(indexed):
    conn, _ = indexed

    assert [hit["path"] for hit in search_notes(conn, "reuniao")] == ["corpo.md"]


def test_search_supports_prefix(indexed):
    conn, _ = indexed

    assert [hit["path"] for hit in search_notes(conn, "lingu")] == ["corpo.md"]
    assert [hit["path"] for hit in search_notes(conn, "reun")] == ["corpo.md"]


def test_path_column_is_not_searchable(indexed):
    conn, _ = indexed

    # "md" só aparece no path (extensão); path é UNINDEXED.
    assert search_notes(conn, "md") == []


def test_search_filters_by_tag(indexed):
    conn, _ = indexed

    assert [hit["path"] for hit in search_notes(conn, "python", tag="guia")] == [
        "titulo.md"
    ]
    assert [hit["path"] for hit in search_notes(conn, "python", tag="dev")] == [
        "titulo.md",
        "corpo.md",
    ]


def test_search_limit_and_offset(indexed):
    conn, _ = indexed

    assert [hit["path"] for hit in search_notes(conn, "python", limit=1)] == [
        "titulo.md"
    ]
    assert [hit["path"] for hit in search_notes(conn, "python", limit=1, offset=1)] == [
        "corpo.md"
    ]


def test_search_special_characters_do_not_raise(indexed):
    conn, _ = indexed

    for query in ['c++', '"', "-", ":", "()", 'c++ " - : ( )']:
        assert isinstance(search_notes(conn, query), list)
    assert search_notes(conn, "+++ --- :::") == []


def test_editing_note_updates_search(indexed):
    conn, vault = indexed
    note = vault / "corpo.md"

    note.write_text("---\ntags: [dev]\n---\nconteudo trocado\n", encoding="utf-8")
    index_note(conn, vault, note)

    assert search_notes(conn, "linguagem") == []
    assert [hit["path"] for hit in search_notes(conn, "trocado")] == ["corpo.md"]


def test_deleting_note_removes_from_search(indexed):
    conn, vault = indexed

    (vault / "corpo.md").unlink()
    index_vault(conn, vault)

    assert search_notes(conn, "reuniao") == []


def test_rebuild_twice_does_not_duplicate_results(indexed):
    conn, vault = indexed

    index_vault(conn, vault)
    index_vault(conn, vault)

    assert [hit["path"] for hit in search_notes(conn, "python")] == [
        "titulo.md",
        "corpo.md",
    ]


def test_search_endpoint(client):
    response = client.get("/search", params={"q": "reuniao"})

    assert response.status_code == 200
    hits = response.json()
    assert [hit["path"] for hit in hits] == ["corpo.md"]
    assert set(hits[0]) == {"path", "title", "snippet", "score"}


def test_search_endpoint_filters_and_validates(client):
    response = client.get("/search", params={"q": "python", "tag": "guia"})
    assert [hit["path"] for hit in response.json()] == ["titulo.md"]

    response = client.get("/search", params={"q": "python", "limit": 1, "offset": 1})
    assert [hit["path"] for hit in response.json()] == ["corpo.md"]

    assert client.get("/search").status_code == 422
    assert client.get("/search", params={"q": ""}).status_code == 422
    assert client.get("/search", params={"q": "x", "limit": 51}).status_code == 422


def test_search_endpoint_symbols_return_empty_list(client):
    response = client.get("/search", params={"q": "+++ ---"})

    assert response.status_code == 200
    assert response.json() == []
