import json

import pytest
from fastapi.testclient import TestClient

from app.core.db import get_conn, init_schema
from app.core.indexer import index_vault
from app.main import create_app


@pytest.fixture
def vault(tmp_path):
    root = tmp_path / "vault"
    (root / "Projetos").mkdir(parents=True)
    (root / "Projetos" / "p1.md").write_text(
        "---\ntitle: Projeto 1\ntags: [projeto]\nstatus: fazendo\nprioridade: 2\nprazo: 2026-05-01\n---\nCorpo\n",
        encoding="utf-8",
    )
    (root / "Projetos" / "p2.md").write_text(
        "---\ntitle: Projeto 2\ntags: [projeto]\nstatus: ideia\nprioridade: 1\n---\nCorpo 2\n",
        encoding="utf-8",
    )
    (root / "Projetos.vbase").write_text(
        "# Comentário importante\n"
        "name: Projetos\n"
        "source:\n"
        "  folder: Projetos/\n"
        "  where:\n"
        "    tag: projeto\n"
        "properties:\n"
        "  status:\n"
        "    type: select\n"
        "    options: [ideia, fazendo, feito]\n"
        "  prioridade:\n"
        "    type: number\n"
        "  prazo:\n"
        "    type: date\n"
        "  cliente:\n"
        "    type: relation\n"
        "views:\n"
        "  - id: tabela\n"
        "    name: Tabela\n"
        "    type: table\n"
        "    columns: [title, status, prioridade, prazo]\n"
        "    sort: [{prop: prioridade, dir: asc}]\n"
        "  - id: kanban\n"
        "    name: Kanban\n"
        "    type: board\n"
        "    group_by: status\n",
        encoding="utf-8",
    )
    (root / "Quebrada.vbase").write_text("properties:\n  x: {type: invalido}\n", encoding="utf-8")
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


def test_list_and_get_databases_including_invalid(client):
    res = client.get("/databases")
    assert res.status_code == 200
    items = {d["path"]: d for d in res.json()}
    assert set(items.keys()) == {"Projetos.vbase", "Quebrada.vbase"}
    assert items["Projetos.vbase"]["has_errors"] is False
    assert items["Quebrada.vbase"]["has_errors"] is True

    detail = client.get("/databases/Projetos.vbase")
    assert detail.status_code == 200
    body = detail.json()
    assert body["name"] == "Projetos"
    assert body["errors"] == []
    assert detail.headers.get("etag") == f'"{body["version"]}"'
    assert body["definition"]["source"]["folder"] == "Projetos/"

    broken = client.get("/databases/Quebrada.vbase")
    assert broken.status_code == 200
    assert broken.json()["definition"] is None
    assert len(broken.json()["errors"]) >= 1

    # .vbase não aparece em /notes nem em /search
    assert "Projetos.vbase" not in [n["path"] for n in client.get("/notes").json()]
    assert "Projetos" not in [h["title"] for h in client.get("/search", params={"q": "Comentário"}).json()]


def test_get_database_rows_with_view_and_temporary_filter_sort(client):
    res = client.get("/databases/Projetos.vbase/rows", params={"view": "kanban"})
    assert res.status_code == 200
    body = res.json()
    assert body["total"] == 2
    assert [g["key"] for g in body["groups"]] == ["ideia", "fazendo", "feito", "__empty__"]

    filtered = client.get(
        "/databases/Projetos.vbase/rows",
        params={
            "filter": json.dumps({"prop": "status", "op": "eq", "value": "fazendo"}),
            "sort": json.dumps([{"prop": "title", "dir": "desc"}]),
        },
    )
    assert filtered.status_code == 200
    assert [r["title"] for r in filtered.json()["rows"]] == ["Projeto 1"]

    bad_filter = client.get(
        "/databases/Projetos.vbase/rows",
        params={"filter": json.dumps({"prop": "status", "op": "drop"})},
    )
    assert bad_filter.status_code == 400


def test_create_and_update_database_preserves_comments(client, vault):
    created = client.post(
        "/databases",
        json={
            "path": "Bases/Tarefas.vbase",
            "name": "Tarefas",
            "source": {"folder": "Tarefas/", "where": {"tag": "tarefa"}},
        },
    )
    assert created.status_code == 201
    assert (vault / "Bases" / "Tarefas.vbase").is_file()

    # Conflito se já existe
    dup = client.post(
        "/databases",
        json={"path": "Bases/Tarefas.vbase", "name": "Tarefas", "source": {}},
    )
    assert dup.status_code == 409

    # PUT exige If-Match e preserva comentários
    cur = client.get("/databases/Projetos.vbase").json()
    assert (
        client.put(
            "/databases/Projetos.vbase",
            json=cur["definition"],
        ).status_code
        == 428
    )
    assert (
        client.put(
            "/databases/Projetos.vbase",
            headers={"If-Match": '"0000000000000000"'},
            json=cur["definition"],
        ).status_code
        == 412
    )

    updated_def = dict(cur["definition"])
    updated_def["properties"] = dict(updated_def["properties"])
    updated_def["properties"]["responsavel"] = {"type": "text", "options": []}
    put = client.put(
        "/databases/Projetos.vbase",
        headers={"If-Match": f'"{cur["version"]}"'},
        json=updated_def,
    )
    assert put.status_code == 200
    assert "responsavel" in put.json()["definition"]["properties"]
    assert "# Comentário importante" in (vault / "Projetos.vbase").read_text(encoding="utf-8")


def test_create_row_matches_source_and_cell_edit_reflects(client, vault):
    res = client.post(
        "/databases/Projetos.vbase/rows",
        json={
            "title": "Projeto Novo",
            "props": {"status": "ideia", "cliente": "[[Acme]]"},
            "template": "# {{title}}\n\nDescrição inicial.\n",
        },
    )
    assert res.status_code == 201
    row = res.json()
    assert row["title"] == "Projeto Novo"
    assert row["path"].startswith("Projetos/")
    assert row["props"]["status"]["value"] == "ideia"
    assert row["props"]["cliente"]["value"] == ["Acme"]
    assert "projeto" in row["props"]["tags"]["value"]

    raw_note = (vault / row["path"]).read_text(encoding="utf-8")
    assert '"[[Acme]]"' in raw_note or "'[[Acme]]'" in raw_note
    assert "Descrição inicial." in raw_note

    # Linha criada aparece imediatamente em /rows
    rows = client.get("/databases/Projetos.vbase/rows").json()
    assert rows["total"] == 3

    # Edição de célula via PATCH /notes/{path}/properties reflete em /rows
    patched = client.patch(
        f"/notes/{row['path']}/properties",
        headers={"If-Match": f'"{row["version"]}"'},
        json={"set": {"status": "feito"}},
    )
    assert patched.status_code == 200
    refreshed = client.get("/databases/Projetos.vbase/rows", params={"view": "kanban"}).json()
    feito_group = next(g for g in refreshed["groups"] if g["key"] == "feito")
    assert feito_group["count"] == 1
    assert feito_group["rows"][0]["path"] == row["path"]
