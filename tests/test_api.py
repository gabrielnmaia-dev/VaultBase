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
