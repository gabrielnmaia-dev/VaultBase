import pytest

from app.core.database_schema import parse_database_yaml
from app.core.db import get_conn, init_schema
from app.core.indexer import index_vault
from app.core.query import (
    InvalidQueryError,
    query_database_rows,
)


@pytest.fixture
def db_env(tmp_path):
    vault = tmp_path / "vault"
    (vault / "Projetos").mkdir(parents=True)
    (vault / "Notas").mkdir(parents=True)

    (vault / "Projetos" / "alpha.md").write_text(
        "---\n"
        "title: Alpha\n"
        "tags: [projeto, web]\n"
        "status: fazendo\n"
        "prioridade: 1\n"
        "prazo: 2026-05-10\n"
        "ativo: true\n"
        'cliente: "[[Acme]]"\n'
        "---\n"
        "Alpha\n",
        encoding="utf-8",
    )
    (vault / "Projetos" / "beta.md").write_text(
        "---\n"
        "title: Beta\n"
        "tags: [projeto, mobile]\n"
        "status: ideia\n"
        "prioridade: 3\n"
        "prazo: 2026-08-01\n"
        "ativo: false\n"
        "cliente: [[Globex]]\n"
        "---\n"
        "Beta\n",
        encoding="utf-8",
    )
    (vault / "Projetos" / "gamma.md").write_text(
        "---\n"
        "title: Gamma\n"
        "tags: [projeto]\n"
        "prioridade: dois\n"
        "---\n"
        "Gamma\n",
        encoding="utf-8",
    )
    (vault / "Notas" / "solta.md").write_text(
        "---\n"
        "title: Solta\n"
        "tags: [nota]\n"
        "status: feito\n"
        "---\n"
        "Solta\n",
        encoding="utf-8",
    )

    db_path = tmp_path / "index.db"
    conn = get_conn(db_path)
    init_schema(conn)
    index_vault(conn, vault)

    vbase_raw = """
name: Projetos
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
  ativo:
    type: checkbox
  cliente:
    type: relation
views:
  - id: tabela
    name: Tabela
    type: table
    columns: [title, status, prazo, prioridade, cliente]
    sort: [{prop: prioridade, dir: asc}]
  - id: kanban
    name: Kanban
    type: board
    group_by: status
"""
    defn, errors = parse_database_yaml(vbase_raw, default_name="Projetos")
    assert errors == [] and defn is not None
    yield conn, vault, defn
    conn.close()


def _titles(result):
    return [r["title"] for r in result["rows"]]


def test_source_folder_and_where_filter(db_env):
    conn, vault, defn = db_env
    res = query_database_rows(conn, vault, defn)
    assert res["total"] == 3
    assert set(_titles(res)) == {"Alpha", "Beta", "Gamma"}

    # Verifica coerção e validade + relação nas duas formas
    by_title = {r["title"]: r for r in res["rows"]}
    assert by_title["Alpha"]["props"]["cliente"] == {
        "value": ["Acme"],
        "type": "relation",
        "valid": True,
    }
    assert by_title["Beta"]["props"]["cliente"] == {
        "value": ["Globex"],
        "type": "relation",
        "valid": True,
    }
    assert by_title["Gamma"]["props"]["prioridade"]["valid"] is False
    assert by_title["Gamma"]["props"]["prioridade"]["type"] == "number"


@pytest.mark.parametrize(
    ("flt", "expected"),
    [
        ({"prop": "status", "op": "eq", "value": "fazendo"}, {"Alpha"}),
        ({"prop": "status", "op": "neq", "value": "fazendo"}, {"Beta", "Gamma"}),
        ({"prop": "title", "op": "contains", "value": "ph"}, {"Alpha"}),
        ({"prop": "title", "op": "not_contains", "value": "a"}, set()),
        ({"prop": "title", "op": "not_contains", "value": "ph"}, {"Beta", "Gamma"}),
        ({"prop": "prioridade", "op": "gt", "value": 1}, {"Beta"}),
        ({"prop": "prioridade", "op": "gte", "value": 1}, {"Alpha", "Beta"}),
        ({"prop": "prioridade", "op": "lt", "value": 3}, {"Alpha"}),
        ({"prop": "prioridade", "op": "lte", "value": 3}, {"Alpha", "Beta"}),
        ({"prop": "prazo", "op": "before", "value": "2026-06-01"}, {"Alpha"}),
        ({"prop": "prazo", "op": "after", "value": "2026-06-01"}, {"Beta"}),
        ({"prop": "status", "op": "in", "value": ["ideia", "fazendo"]}, {"Alpha", "Beta"}),
        ({"prop": "status", "op": "is_empty"}, {"Gamma"}),
        ({"prop": "status", "op": "is_not_empty"}, {"Alpha", "Beta"}),
        ({"prop": "tags", "op": "contains", "value": "web"}, {"Alpha"}),
        ({"prop": "folder", "op": "eq", "value": "Projetos/"}, {"Alpha", "Beta", "Gamma"}),
        ({"prop": "path", "op": "contains", "value": "beta"}, {"Beta"}),
        ({"prop": "updated", "op": "gt", "value": 0}, {"Alpha", "Beta", "Gamma"}),
    ],
)
def test_all_operators_and_pseudo_props(db_env, flt, expected):
    conn, vault, defn = db_env
    res = query_database_rows(conn, vault, defn, extra_filter=flt)
    assert set(_titles(res)) == expected


def test_nested_and_or_filter_and_empty_filter(db_env):
    conn, vault, defn = db_env
    flt = {
        "and": [
            {
                "or": [
                    {"prop": "status", "op": "eq", "value": "fazendo"},
                    {"prop": "status", "op": "is_empty"},
                ]
            },
            {"prop": "title", "op": "not_contains", "value": "Gamma"},
        ]
    }
    res = query_database_rows(conn, vault, defn, extra_filter=flt)
    assert _titles(res) == ["Alpha"]

    empty_res = query_database_rows(conn, vault, defn, extra_filter={})
    assert empty_res["total"] == 3


def test_sort_and_pagination(db_env):
    conn, vault, defn = db_env
    res = query_database_rows(
        conn,
        vault,
        defn,
        extra_sort=[{"prop": "title", "dir": "desc"}],
        limit=2,
        offset=1,
    )
    assert res["total"] == 3
    assert _titles(res) == ["Beta", "Alpha"]


def test_board_groups_include_options_and_empty_column(db_env):
    conn, vault, defn = db_env
    res = query_database_rows(conn, vault, defn, view_id="kanban")
    groups = res["groups"]
    assert groups is not None
    keys = [g["key"] for g in groups]
    assert keys == ["ideia", "fazendo", "pausado", "feito", "__empty__"]
    counts = {g["key"]: g["count"] for g in groups}
    assert counts["ideia"] == 1
    assert counts["fazendo"] == 1
    assert counts["pausado"] == 0
    assert counts["feito"] == 0
    assert counts["__empty__"] == 1


def test_sql_injection_attempts_are_neutralized_or_rejected(db_env):
    conn, vault, defn = db_env

    # Nome de propriedade malicioso vira parâmetro, não SQL.
    res = query_database_rows(
        conn,
        vault,
        defn,
        extra_filter={
            "prop": "status' OR 1=1 --",
            "op": "eq",
            "value": "x' OR '1'='1",
        },
    )
    assert res["total"] == 0
    assert conn.execute("SELECT COUNT(*) FROM notes").fetchone()[0] == 4

    # Operador fora da whitelist é rejeitado.
    with pytest.raises(InvalidQueryError):
        query_database_rows(
            conn,
            vault,
            defn,
            extra_filter={"prop": "status", "op": "eq OR 1=1", "value": "a"},
        )

    # Direção de sort fora da whitelist é rejeitada.
    with pytest.raises(InvalidQueryError):
        query_database_rows(
            conn,
            vault,
            defn,
            extra_sort=[{"prop": "title", "dir": "asc; DROP TABLE notes;--"}],
        )

    # Profundidade excessiva é rejeitada.
    deep = {"prop": "status", "op": "eq", "value": "ideia"}
    for _ in range(10):
        deep = {"and": [deep]}
    with pytest.raises(InvalidQueryError):
        query_database_rows(conn, vault, defn, extra_filter=deep)

    # Excesso de nós é rejeitado.
    wide = {"or": [{"prop": "status", "op": "eq", "value": f"v{i}"} for i in range(60)]}
    with pytest.raises(InvalidQueryError):
        query_database_rows(conn, vault, defn, extra_filter=wide)
