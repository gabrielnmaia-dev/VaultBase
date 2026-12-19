import json

from app.core.database_schema import parse_database_yaml
from app.core.db import get_conn, init_schema
from app.core.indexer import index_database, index_vault, remove_database
from app.core.watcher import VaultEventHandler


def make_conn(tmp_path):
    conn = get_conn(tmp_path / "index.db")
    init_schema(conn)
    return conn


def test_parse_valid_database_yaml():
    raw = """
source:
  folder: Projetos/
  where:
    tag: projeto
properties:
  status:
    type: select
    options: [ideia, fazendo, pausado, feito]
  prazo:
    type: date
  prioridade:
    type: number
  cliente:
    type: relation
views:
  - id: tabela
    name: Tabela
    type: table
    columns: [title, status, prazo, prioridade]
    sort: [{prop: prazo, dir: asc}]
    filter: null
  - id: kanban
    name: Kanban
    type: board
    group_by: status
  - id: agenda
    name: Agenda
    type: calendar
    date_prop: prazo
"""
    defn, errors = parse_database_yaml(raw, default_name="Projetos")

    assert errors == []
    assert defn is not None
    assert defn.name == "Projetos"
    assert defn.source.folder == "Projetos/"
    assert defn.properties["status"].type == "select"
    assert defn.properties["status"].options == ["ideia", "fazendo", "pausado", "feito"]
    assert len(defn.views) == 3


def test_parse_invalid_database_yaml_returns_errors_without_raising():
    defn, errors = parse_database_yaml("source: [quebrado\n", default_name="Quebrada")
    assert defn is None
    assert len(errors) >= 1

    defn2, errors2 = parse_database_yaml(
        """
properties:
  x:
    type: tipo_inexistente
views:
  - id: v1
    name: V1
    type: board
""",
        default_name="Invalida",
    )
    assert defn2 is None
    assert len(errors2) >= 1


def test_parse_database_yaml_validates_board_group_by_and_calendar_date_prop():
    defn, errors = parse_database_yaml(
        """
properties:
  status: {type: select, options: [a, b]}
views:
  - {id: k, name: Kanban, type: board}
  - {id: c, name: Cal, type: calendar}
""",
        default_name="SemCampos",
    )
    assert defn is None
    assert any("group_by" in e for e in errors)
    assert any("date_prop" in e for e in errors)


def test_index_vault_indexes_vbase_isolated_from_notes_and_fts(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    (vault / "nota.md").write_text("# Nota normal\n", encoding="utf-8")
    (vault / "Projetos.vbase").write_text(
        "name: Projetos\nsource: {folder: Projetos/}\nproperties: {}\nviews: []\n",
        encoding="utf-8",
    )
    (vault / "Quebrada.vbase").write_text(
        "properties:\n  status: {type: nope}\n",
        encoding="utf-8",
    )
    (vault / ".trash").mkdir()
    (vault / ".trash" / "oculta.vbase").write_text("source: {}\n", encoding="utf-8")

    conn = make_conn(tmp_path)
    index_vault(conn, vault)

    # .vbase NÃO entra em notes nem em notes_fts
    note_paths = [r["path"] for r in conn.execute("SELECT path FROM notes")]
    assert note_paths == ["nota.md"]
    fts_paths = [r["path"] for r in conn.execute("SELECT path FROM notes_fts")]
    assert fts_paths == ["nota.md"]

    # .vbase válidas e inválidas entram em databases (exceto ocultas)
    dbs = {
        r["path"]: r
        for r in conn.execute("SELECT path, name, definition_json, errors_json FROM databases")
    }
    assert set(dbs.keys()) == {"Projetos.vbase", "Quebrada.vbase"}
    assert json.loads(dbs["Projetos.vbase"]["errors_json"]) == []
    assert json.loads(dbs["Projetos.vbase"]["definition_json"])["name"] == "Projetos"
    assert dbs["Quebrada.vbase"]["definition_json"] is None
    assert len(json.loads(dbs["Quebrada.vbase"]["errors_json"])) >= 1

    # Remover .vbase do disco limpa da tabela databases
    (vault / "Projetos.vbase").unlink()
    index_vault(conn, vault)
    remaining = [r["path"] for r in conn.execute("SELECT path FROM databases")]
    assert remaining == ["Quebrada.vbase"]


def test_watcher_handles_vbase_create_modify_and_delete(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    db_path = tmp_path / "index.db"
    conn = get_conn(db_path)
    init_schema(conn)
    conn.close()

    handler = VaultEventHandler(vault, db_path, debounce_seconds=0)
    try:
        vbase = vault / "Tarefas.vbase"
        vbase.write_text("name: Tarefas\nsource: {}\n", encoding="utf-8")
        index_database(handler._conn, vault, vbase)
        assert (
            handler._conn.execute("SELECT name FROM databases WHERE path = 'Tarefas.vbase'").fetchone()["name"]
            == "Tarefas"
        )

        # Evento via _rel deve aceitar .vbase
        assert handler._rel(str(vbase)) == "Tarefas.vbase"
        assert handler._rel(str(vault / ".oculta.vbase")) is None

        remove_database(handler._conn, "Tarefas.vbase")
        assert (
            handler._conn.execute("SELECT COUNT(*) FROM databases").fetchone()[0] == 0
        )
    finally:
        handler.close()
