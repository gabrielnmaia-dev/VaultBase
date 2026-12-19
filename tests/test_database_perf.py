import random
import time

from app.core.database_schema import parse_database_yaml
from app.core.db import get_conn, init_schema
from app.core.indexer import index_vault
from app.core.query import query_database_rows


def test_database_query_performance_5000_notes(tmp_path):
    vault = tmp_path / "vault"
    folder = vault / "Projetos"
    folder.mkdir(parents=True)
    rng = random.Random(42)
    statuses = ["ideia", "fazendo", "pausado", "feito"]

    for i in range(5000):
        status = statuses[i % len(statuses)]
        prio = rng.randint(1, 5)
        month = (i % 12) + 1
        day = (i % 28) + 1
        (folder / f"item-{i:04d}.md").write_text(
            f"---\n"
            f"title: Item {i:04d}\n"
            f"tags: [projeto]\n"
            f"status: {status}\n"
            f"prioridade: {prio}\n"
            f"prazo: 2026-{month:02d}-{day:02d}\n"
            f"---\n"
            f"Conteudo {i}\n",
            encoding="utf-8",
        )

    db_path = tmp_path / "index.db"
    conn = get_conn(db_path)
    init_schema(conn)

    t0 = time.perf_counter()
    index_vault(conn, vault)
    index_ms = (time.perf_counter() - t0) * 1000

    defn, errors = parse_database_yaml(
        """
name: Projetos
source:
  folder: Projetos/
  where:
    tag: projeto
properties:
  status: {type: select, options: [ideia, fazendo, pausado, feito]}
  prioridade: {type: number}
  prazo: {type: date}
views:
  - id: tabela
    name: Tabela
    type: table
    sort: [{prop: prazo, dir: asc}]
  - id: kanban
    name: Kanban
    type: board
    group_by: status
""",
        default_name="Projetos",
    )
    assert errors == [] and defn is not None

    t1 = time.perf_counter()
    page = query_database_rows(conn, vault, defn, view_id="tabela", limit=100, offset=0)
    page_ms = (time.perf_counter() - t1) * 1000

    t2 = time.perf_counter()
    filtered = query_database_rows(
        conn,
        vault,
        defn,
        extra_filter={
            "and": [
                {"prop": "status", "op": "eq", "value": "fazendo"},
                {"prop": "prioridade", "op": "gte", "value": 4},
            ]
        },
        extra_sort=[{"prop": "prioridade", "dir": "desc"}],
        limit=100,
    )
    filtered_ms = (time.perf_counter() - t2) * 1000

    t3 = time.perf_counter()
    board = query_database_rows(conn, vault, defn, view_id="kanban", limit=500)
    board_ms = (time.perf_counter() - t3) * 1000

    conn.close()

    print(
        f"\n[PERF 5000 notas] index={index_ms:.1f}ms "
        f"page100={page_ms:.1f}ms filter+sort={filtered_ms:.1f}ms board500={board_ms:.1f}ms"
    )
    assert page["total"] == 5000
    assert len(page["rows"]) == 100
    assert filtered["total"] > 0
    assert board["groups"] is not None
    # Limites amplos para não flakar em CI, garantindo que não há O(N^2).
    assert page_ms < 2000
    assert filtered_ms < 2000
    assert board_ms < 3000
