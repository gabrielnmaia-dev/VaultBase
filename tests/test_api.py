import pytest
from fastapi.testclient import TestClient

from app.core.db import get_conn, init_schema
from app.core.indexer import index_vault
from app.main import create_app


@pytest.fixture
def vault(tmp_path):
    root = tmp_path / "vault"
    root.mkdir()
    (root / "alvo.md").write_text("---\ntitle: Alvo\n---\n# Alvo\n", encoding="utf-8")
    (root / "nota.md").write_text(
        "---\ntitle: Minha nota\ntags: [dev, python]\nstatus: rascunho\n---\n"
        "[[ALVO]] e [[Outro|alias]]\n",
        encoding="utf-8",
    )
    return root


@pytest.fixture
def client(vault, tmp_path):
    db_path = tmp_path / "index.db"
    conn = get_conn(db_path)
    init_schema(conn)
    index_vault(conn, vault)
    conn.close()

    app = create_app(vault_path=vault, db_path=db_path)
    with TestClient(app, base_url="http://127.0.0.1") as test_client:
        yield test_client


def test_health(client):
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_lists_notes_and_filters_by_tag(client):
    response = client.get("/notes")

    assert response.status_code == 200
    assert [note["path"] for note in response.json()] == ["alvo.md", "nota.md"]

    response = client.get("/notes", params={"tag": "dev"})
    assert [note["path"] for note in response.json()] == ["nota.md"]


def test_get_note_returns_detail(client):
    response = client.get("/notes/nota.md")

    assert response.status_code == 200
    body = response.json()
    assert body["title"] == "Minha nota"
    assert body["tags"] == ["dev", "python"]
    assert body["props"] == {"status": "rascunho"}
    assert body["links"] == ["ALVO", "Outro"]
    assert isinstance(body["version"], str) and len(body["version"]) == 16
    assert response.headers.get("etag") == f'"{body["version"]}"'


def test_patch_note_properties_updates_and_preserves_body(client, vault):
    detail = client.get("/notes/nota.md")
    version = detail.json()["version"]

    # Sem If-Match -> 428
    missing = client.patch(
        "/notes/nota.md/properties",
        json={"set": {"status": "feito"}},
    )
    assert missing.status_code == 428

    # Versão errada -> 412
    stale = client.patch(
        "/notes/nota.md/properties",
        headers={"If-Match": '"0000000000000000"'},
        json={"set": {"status": "feito"}},
    )
    assert stale.status_code == 412

    # Versão correta -> 200, reindexa e devolve nova versão
    patched = client.patch(
        "/notes/nota.md/properties",
        headers={"If-Match": f'"{version}"'},
        json={
            "set": {"status": "feito", "cliente": "[[Alvo]]", "prioridade": 3},
            "unset": [],
        },
    )
    assert patched.status_code == 200
    body = patched.json()
    assert body["props"]["status"] == "feito"
    assert body["props"]["cliente"] == "[[Alvo]]"
    assert body["version"] != version
    assert patched.headers.get("etag") == f'"{body["version"]}"'

    raw = (vault / "nota.md").read_text(encoding="utf-8")
    assert '"[[Alvo]]"' in raw or "'[[Alvo]]'" in raw
    assert "[[ALVO]] e [[Outro|alias]]" in raw

    # Unset remove propriedade
    removed = client.patch(
        "/notes/nota.md/properties",
        headers={"If-Match": body["version"]},
        json={"unset": ["prioridade"]},
    )
    assert removed.status_code == 200
    assert "prioridade" not in removed.json()["props"]


def test_patch_note_properties_rejects_unsafe_or_missing(client):
    res_unsafe = client.patch(
        "/notes/..%2Ffora.md/properties",
        headers={"If-Match": '"abc"'},
        json={"set": {"a": 1}},
    )
    assert res_unsafe.status_code == 400

    res_missing = client.patch(
        "/notes/nao-existe.md/properties",
        headers={"If-Match": '"abc"'},
        json={"set": {"a": 1}},
    )
    assert res_missing.status_code == 404


def test_get_backlinks_is_case_insensitive(client):
    response = client.get("/notes/alvo.md/backlinks")

    assert response.status_code == 200
    assert response.json() == [{"path": "nota.md", "title": "Minha nota"}]


def test_missing_note_returns_404(client):
    response = client.get("/notes/nao-existe.md")

    assert response.status_code == 404


@pytest.mark.parametrize("path", ["nota.txt", "..%2Ffora.md"])
def test_unsafe_path_returns_400(client, path):
    response = client.get(f"/notes/{path}")

    assert response.status_code == 400


def test_lists_tags(client):
    response = client.get("/tags")

    assert response.status_code == 200
    assert response.json() == ["dev", "python"]


def test_rebuild_is_idempotent_and_reflects_edits(client, vault):
    assert client.post("/index/rebuild").json() == {"status": "ok"}
    assert client.post("/index/rebuild").json() == {"status": "ok"}
    assert len(client.get("/notes").json()) == 2

    (vault / "nota.md").write_text(
        "---\ntitle: Editada\ntags: [dev]\n---\ncorpo novo\n", encoding="utf-8"
    )
    assert client.post("/index/rebuild").status_code == 200
    assert client.get("/notes/nota.md").json()["title"] == "Editada"

    (vault / "alvo.md").unlink()
    assert client.post("/index/rebuild").status_code == 200
    assert [note["path"] for note in client.get("/notes").json()] == ["nota.md"]


def test_create_note_via_api_returns_201_and_reindexes(client, vault):
    response = client.post(
        "/notes",
        json={
            "path": "Projetos/nova.md",
            "title": "Nova nota",
            "body": "Conteúdo com [[Alvo]]",
            "tags": ["dev", "novo"],
        },
    )

    assert response.status_code == 201
    body = response.json()
    assert body["path"] == "Projetos/nova.md"
    assert body["title"] == "Nova nota"
    assert body["body"] == "Conteúdo com [[Alvo]]"
    assert body["tags"] == ["dev", "novo"]
    assert body["links"] == ["Alvo"]
    assert response.headers.get("etag") == f'"{body["version"]}"'
    assert (vault / "Projetos" / "nova.md").is_file()
    assert any(
        note["path"] == "Projetos/nova.md" for note in client.get("/notes").json()
    )
    assert "novo" in client.get("/tags").json()
    assert client.get("/notes/alvo.md/backlinks").json() == [
        {"path": "Projetos/nova.md", "title": "Nova nota"},
        {"path": "nota.md", "title": "Minha nota"},
    ]


def test_create_note_conflict_and_invalid_input(client, vault):
    original = (vault / "alvo.md").read_text(encoding="utf-8")

    conflict = client.post(
        "/notes",
        json={"path": "alvo.md", "title": "Outro", "body": "não deve gravar"},
    )
    assert conflict.status_code == 409
    assert (vault / "alvo.md").read_text(encoding="utf-8") == original

    empty = client.post("/notes", json={"title": "   ", "body": "x"})
    assert empty.status_code == 400

    traversal = client.post(
        "/notes", json={"path": "../fora.md", "title": "Fora", "body": "x"}
    )
    assert traversal.status_code == 400
    assert not (vault.parent / "fora.md").exists()

    bad_folder = client.post(
        "/notes", json={"title": "Nova", "folder": "alvo.md", "body": "x"}
    )
    assert bad_folder.status_code == 400


def test_update_note_via_api_checks_if_match_and_preserves_body(client, vault):
    detail = client.get("/notes/nota.md").json()

    missing = client.put(
        "/notes/nota.md",
        json={"title": "Sem versão", "body": "x", "tags": []},
    )
    assert missing.status_code == 428

    stale = client.put(
        "/notes/nota.md",
        headers={"If-Match": '"0000000000000000"'},
        json={"title": "Versão velha", "body": "x", "tags": []},
    )
    assert stale.status_code == 412

    # Cria um comentário no frontmatter para conferir o round-trip.
    raw = (vault / "nota.md").read_text(encoding="utf-8")
    (vault / "nota.md").write_text(
        raw.replace("title:", "# comentário preservado\ntitle:", 1),
        encoding="utf-8",
    )
    detail = client.get("/notes/nota.md").json()

    updated = client.put(
        "/notes/nota.md",
        headers={"If-Match": f'"{detail["version"]}"'},
        json={
            "title": "Nota atualizada",
            "body": "Novo corpo\ncom [[Outro]]",
            "tags": ["python", "editada"],
            "set": {"status": "feito", "prioridade": 2},
            "unset": ["antiga"],
        },
    )

    assert updated.status_code == 200
    body = updated.json()
    assert body["title"] == "Nota atualizada"
    assert body["body"] == "Novo corpo\ncom [[Outro]]"
    assert body["tags"] == ["editada", "python"]
    assert body["props"] == {"prioridade": "2", "status": "feito"}
    assert body["links"] == ["Outro"]
    assert body["version"] != detail["version"]
    assert updated.headers.get("etag") == f'"{body["version"]}"'
    assert "# comentário preservado" in (vault / "nota.md").read_text(encoding="utf-8")
    assert [
        n["path"] for n in client.get("/notes", params={"tag": "editada"}).json()
    ] == ["nota.md"]
    assert (
        client.get("/search", params={"q": "Novo corpo"}).json()[0]["path"] == "nota.md"
    )
