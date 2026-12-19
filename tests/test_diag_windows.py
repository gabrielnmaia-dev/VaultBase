"""Diagnóstico da falha no Windows: kanban não enxerga nota após PATCH.

Este teste só tem propósito de diagnóstico no CI. Imprime caminhos no índice,
props da nota depois do PATCH, bytes no disco, mtime_ns e resultado da consulta
/rows. Não deve ser usado como teste de regressão permanente.
"""

import json
import os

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
        "---\ntitle: Projeto 1\ntags: [projeto]\nstatus: fazendo\nprioridade: 2\n---\nCorpo\n",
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
        "views:\n"
        "  - id: kanban\n"
        "    name: Kanban\n"
        "    type: board\n"
        "    group_by: status\n",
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


def test_diag_windows_kanban_after_patch(client, vault, tmp_path):
    # 1. Cria uma linha
    res = client.post(
        "/databases/Projetos.vbase/rows",
        json={
            "title": "Projeto Novo",
            "props": {"status": "ideia"},
            "template": "# {{title}}\n\nDesc.\n",
        },
    )
    assert res.status_code == 201
    row = res.json()
    note_rel = row["path"]
    print(f"\n[DIAG] nota criada em: {note_rel!r}")
    print(f"[DIAG] versão da nota criada: {row.get('version')!r}")

    # 2. Diagnóstico ANTES do PATCH: mtime_ns e caminho no disco
    disk_path = vault / note_rel
    mtime_ns_before = disk_path.stat().st_mtime_ns if disk_path.is_file() else None
    print(f"\n[DIAG] mtime_ns ANTES do PATCH: {mtime_ns_before!r}")

    # 3. PATCH status para "feito"
    patched = client.patch(
        f"/notes/{note_rel}/properties",
        headers={"If-Match": f'"{row["version"]}"'},
        json={"set": {"status": "feito"}},
    )
    print(f"\n[DIAG] PATCH status=feito -> status {patched.status_code}")
    if patched.status_code != 200:
        print(f"[DIAG] corpo do PATCH: {patched.text}")
    assert patched.status_code == 200

    # 4. Diagnósticos depois do PATCH
    # 4a. Lista de caminhos em GET /notes
    notes_list = client.get("/notes").json()
    print(f"\n[DIAG] caminhos em GET /notes: {[n['path'] for n in notes_list]!r}")

    # 4b. Props de GET /notes/{path}
    note_detail = client.get(f"/notes/{note_rel}")
    print(f"\n[DIAG] GET /notes/{note_rel} -> status {note_detail.status_code}")
    if note_detail.status_code == 200:
        note_json = note_detail.json()
        print(f"[DIAG] props da nota: {note_json.get('props')!r}")
        print(f"[DIAG] version da nota: {note_json.get('version')!r}")

    # 4c. Bytes e mtime_ns no disco depois da escrita
    disk_bytes = disk_path.read_bytes()
    mtime_ns_after = disk_path.stat().st_mtime_ns
    print(f"\n[DIAG] caminho no disco: {disk_path!r}")
    print(f"[DIAG] existe no disco: {disk_path.is_file()}")
    print(f"[DIAG] bytes no disco (primeiros 300): {disk_bytes[:300]!r}")
    print(f"[DIAG] mtime_ns do disco DEPOIS do PATCH: {mtime_ns_after!r}")
    print(f"[DIAG] mtime_ns mudou? {mtime_ns_before != mtime_ns_after}")

    # 4. Diagnósticos no índice (banco)
    import sqlite3

    db_path = tmp_path / "index.db"
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    note_row = conn.execute(
        "SELECT path, title, updated_at, content_hash FROM notes WHERE path = ?",
        (note_rel,),
    ).fetchone()
    print(f"\n[DIAG] linha no índice notes: {dict(note_row) if note_row else None!r}")
    props_rows = conn.execute(
        "SELECT key, value_text, value_type FROM props WHERE note_path = ? ORDER BY key",
        (note_rel,),
    ).fetchall()
    print(f"[DIAG] props no índice: {[dict(r) for r in props_rows]!r}")
    conn.close()

    # 5. Consulta /rows com view kanban
    refreshed = client.get(
        "/databases/Projetos.vbase/rows", params={"view": "kanban"}
    ).json()
    print(f"\n[DIAG] grupos do kanban:")
    for g in refreshed["groups"]:
        print(f"  [DIAG]   key={g['key']!r} count={g['count']} rows={[r['path'] for r in g['rows']]}")

    feito_group = next((g for g in refreshed["groups"] if g["key"] == "feito"), None)
    print(f"\n[DIAG] grupo 'feito': {feito_group!r}")
    print(f"[DIAG] count do 'feito': {feito_group['count'] if feito_group else 'AUSENTE'}")

    # Falha proposital para capturar os prints no CI
    assert False, "DIAGNÓSTICO: ver os prints acima no CI do Windows"
