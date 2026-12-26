import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.core.db import get_conn, init_schema
from app.core.indexer import index_vault
from app.main import create_app


@pytest.fixture
def vault(tmp_path):
    root = tmp_path / "vault"
    root.mkdir()
    (root / "alvo.md").write_text(
        "---\ntitle: Alvo\ntags: [base]\n---\n# Alvo\n\nconteúdo do alvo\n",
        encoding="utf-8",
    )
    (root / "nota.md").write_text(
        "---\ntitle: Minha nota\n# comentário\ntags: [dev]\n---\n"
        "Veja [[alvo|apelido]], [[ALVO#Seção]] e [[nota|eu]].\n\n"
        "```md\n[[alvo]] dentro de fence\n```\n\n"
        "Inline `[[alvo]]` não muda.\n\n"
        "Embed ![[alvo]] também não muda.\n",
        encoding="utf-8",
    )
    (root / "outra.md").write_text(
        "---\ntitle: Outra\n---\nLink [[nota]] e [[Nota|outro]]\n",
        encoding="utf-8",
    )
    (root / "Clientes").mkdir()
    (root / "Clientes" / "cliente.md").write_text(
        "---\ntitle: Cliente\n---\nSem links\n", encoding="utf-8"
    )
    (root / ".hidden").mkdir()
    (root / ".hidden" / "oculta.md").write_text("# Oculta\n", encoding="utf-8")
    return root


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


def test_move_dry_run_then_apply_rewrites_links(client, vault):
    source = vault / "nota.md"
    before = source.read_text(encoding="utf-8")
    version = client.get("/notes/nota.md").json()["version"]

    dry = client.post(
        "/notes/nota.md/move",
        headers={"If-Match": f'"{version}"'},
        json={"new_path": "Projetos/Novo.md", "dry_run": True},
    )
    assert dry.status_code == 200
    body = dry.json()
    assert body["dry_run"] is True
    assert body["from_path"] == "nota.md"
    assert body["to_path"] == "Projetos/Novo.md"
    assert body["note"] is None
    assert (vault / "Projetos" / "Novo.md").exists() is False
    assert source.read_text(encoding="utf-8") == before

    updates = {item["path"]: item for item in body["updated_links"]}
    assert updates["nota.md"]["replacements"] == 1
    assert updates["outra.md"]["replacements"] == 2
    assert updates["outra.md"]["title"] == "Outra"

    applied = client.post(
        "/notes/nota.md/move",
        headers={"If-Match": f'"{version}"'},
        json={"new_path": "Projetos/Novo.md"},
    )
    assert applied.status_code == 200
    result = applied.json()
    assert result["dry_run"] is False
    assert result["updated_links"] == body["updated_links"]
    assert result["note"]["path"] == "Projetos/Novo.md"
    assert result["note"]["title"] == "Minha nota"
    assert source.exists() is False
    assert (vault / "Projetos" / "Novo.md").is_file()

    moved = (vault / "Projetos" / "Novo.md").read_text(encoding="utf-8")
    assert "[[alvo|apelido]]" in moved
    assert "[[ALVO#Seção]]" in moved
    assert "[[Projetos/Novo|eu]]" in moved
    assert "```md\n[[alvo]] dentro de fence\n```" in moved
    assert "`[[alvo]]`" in moved
    assert "![[alvo]]" in moved

    other = (vault / "outra.md").read_text(encoding="utf-8")
    assert "[[Projetos/Novo]]" in other
    assert "[[Projetos/Novo|outro]]" in other
    # Frontmatter e comentário preservados pelo round-trip.
    assert "# comentário" in moved
    assert "# comentário" not in other

    # Índice atualizado: antigo sumiu, novo aparece e link resolve no grafo.
    paths = [row["path"] for row in client.get("/notes").json()]
    assert "nota.md" not in paths
    assert "Projetos/Novo.md" in paths
    graph = client.get("/graph").json()
    assert any(
        edge["source"] == "outra.md" and edge["target"] == "Projetos/Novo.md"
        for edge in graph["edges"]
    )


def test_move_can_disable_link_updates_and_override_title(client, vault):
    version = client.get("/notes/nota.md").json()["version"]
    response = client.post(
        "/notes/nota.md/move",
        headers={"If-Match": f'"{version}"'},
        json={
            "new_path": "Renomeada.md",
            "update_links": False,
            "new_title": "Título Novo",
        },
    )
    assert response.status_code == 200
    detail = response.json()["note"]
    assert detail["title"] == "Título Novo"
    assert response.json()["updated_links"] == []
    moved = (vault / "Renomeada.md").read_text(encoding="utf-8")
    assert "[[alvo|apelido]]" in moved
    assert "[[nota|eu]]" in moved
    assert "title: Título Novo" in moved
    assert "# comentário" in moved
    assert "[[nota]]" in (vault / "outra.md").read_text(encoding="utf-8")


def test_move_requires_if_match_and_rejects_bad_paths(client, vault):
    missing = client.post(
        "/notes/nota.md/move",
        json={"new_path": "Novo.md"},
    )
    assert missing.status_code == 428

    stale = client.post(
        "/notes/nota.md/move",
        headers={"If-Match": '"0000000000000000"'},
        json={"new_path": "Novo.md"},
    )
    assert stale.status_code == 412

    version = client.get("/notes/nota.md").json()["version"]
    headers = {"If-Match": f'"{version}"'}

    for bad_target in ["../fora.md", "/tmp/fora.md", ".oculta/x.md", "nota.txt"]:
        res = client.post(
            "/notes/nota.md/move",
            headers=headers,
            json={"new_path": bad_target},
        )
        assert res.status_code == 400, bad_target

    same = client.post(
        "/notes/nota.md/move",
        headers=headers,
        json={"new_path": "nota.md"},
    )
    assert same.status_code == 400

    conflict = client.post(
        "/notes/nota.md/move",
        headers=headers,
        json={"new_path": "alvo.md"},
    )
    assert conflict.status_code == 409

    not_found = client.post(
        "/notes/nao-existe.md/move",
        headers=headers,
        json={"new_path": "Novo.md"},
    )
    assert not_found.status_code == 404


def test_delete_moves_to_trash_and_removes_from_index(client, vault):
    version = client.get("/notes/nota.md").json()["version"]

    missing = client.delete("/notes/nota.md")
    assert missing.status_code == 428

    stale = client.delete(
        "/notes/nota.md", headers={"If-Match": '"0000000000000000"'}
    )
    assert stale.status_code == 412

    deleted = client.delete(
        "/notes/nota.md", headers={"If-Match": f'"{version}"'}
    )
    assert deleted.status_code == 200
    body = deleted.json()
    assert body == {
        "status": "ok",
        "from_path": "nota.md",
        "trash_path": ".trash/nota.md",
    }
    assert not (vault / "nota.md").exists()
    assert (vault / ".trash" / "nota.md").is_file()
    assert client.get("/notes/nota.md").status_code == 404
    assert "nota.md" not in [n["path"] for n in client.get("/notes").json()]

    # Colisão no .trash gera novo nome e mantém o arquivo anterior.
    (vault / ".trash" / "alvo.md").write_text("antigo\n", encoding="utf-8")
    version2 = client.get("/notes/alvo.md").json()["version"]
    deleted2 = client.delete(
        "/notes/alvo.md", headers={"If-Match": f'"{version2}"'}
    )
    assert deleted2.status_code == 200
    assert deleted2.json()["trash_path"].startswith(".trash/alvo-")
    assert (vault / ".trash" / "alvo.md").read_text(encoding="utf-8") == "antigo\n"

    unsafe = client.delete(
        "/notes/..%2Ffora.md", headers={"If-Match": '"abc"'}
    )
    assert unsafe.status_code == 400
    absent = client.delete(
        "/notes/nao-existe.md", headers={"If-Match": '"abc"'}
    )
    assert absent.status_code == 404


def test_folders_create_list_and_validation(client, vault):
    listed = client.get("/folders")
    assert listed.status_code == 200
    assert listed.json() == ["Clientes"]

    created = client.post("/folders", json={"path": "Projetos/Sub"})
    assert created.status_code == 201
    assert created.json() == {"path": "Projetos/Sub"}
    assert (vault / "Projetos" / "Sub").is_dir()

    existing = client.post("/folders", json={"path": "Clientes"})
    assert existing.status_code == 409

    assert client.get("/folders").json() == [
        "Clientes",
        "Projetos",
        "Projetos/Sub",
    ]

    for bad in ["../fora", "..\\fora", "/abs", ".oculta", "a/.b"]:
        res = client.post("/folders", json={"path": bad})
        assert res.status_code == 400, bad


def test_index_status_counts_and_delete_index(client, vault):
    status = client.get("/index/status")
    assert status.status_code == 200
    data = status.json()
    assert data["vault_path"] == str(vault)
    assert data["note_count"] == 4
    assert data["folder_count"] == 1
    assert data["database_count"] == 0
    assert data["tag_count"] == 2
    assert data["link_count"] == 5
    assert isinstance(data["last_rebuild_at"], float)
    assert data["last_rebuild_ok"] is True

    (vault / "Clientes" / "novo.md").write_text("# Novo\n[[alvo]]\n", encoding="utf-8")
    cleared = client.delete("/index")
    assert cleared.status_code == 200
    assert cleared.json() == {"status": "ok", "note_count": 5}
    assert client.get("/notes/Clientes/novo.md").status_code == 200
    assert client.post("/index/rebuild").json() == {"status": "ok"}
    assert client.get("/index/status").json()["note_count"] == 5


def test_reset_index_clears_orphan_rows(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    (vault / "a.md").write_text("# A\n", encoding="utf-8")
    db_path = tmp_path / "index.db"
    conn = get_conn(db_path)
    init_schema(conn)
    index_vault(conn, vault)
    # Simula linhas órfãs em tags/links/databases.
    conn.execute("INSERT INTO databases VALUES ('x.vbase', 'X', NULL, '[]', 1.0)")
    conn.commit()
    app = create_app(vault_path=vault, db_path=db_path, start_watcher=False)
    with TestClient(app, base_url="http://127.0.0.1") as test_client:
        res = test_client.delete("/index")
        assert res.json() == {"status": "ok", "note_count": 1}
    row = sqlite3.connect(db_path).execute(
        "SELECT COUNT(*) FROM databases"
    ).fetchone()
    assert row[0] == 0
    conn.close()


def test_new_endpoints_enforce_token(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    (vault / "nota.md").write_text("# Nota\n", encoding="utf-8")
    app = create_app(
        vault_path=vault,
        db_path=tmp_path / "index.db",
        start_watcher=False,
        api_token="x",
    )
    with TestClient(app, base_url="http://127.0.0.1") as client:
        assert client.get("/index/status").status_code == 401
        assert client.delete("/index").status_code == 401
        assert client.get("/folders").status_code == 401
        assert client.post("/folders", json={"path": "A"}).status_code == 401
        assert client.post("/notes/nota.md/move", json={"new_path": "b.md"}).status_code == 401
        assert client.delete("/notes/nota.md").status_code == 401
