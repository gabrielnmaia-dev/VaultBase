import random
import time

from app.core import graph
from app.core.db import get_conn, init_schema
from app.core.indexer import index_vault


def test_graph_performance_on_large_vault(tmp_path):
    random.seed(42)
    vault = tmp_path / "vault"
    vault.mkdir()
    total = 2000
    stems = [f"nota{i:04d}" for i in range(total)]

    for i, stem in enumerate(stems):
        folder = f"pasta{i % 40:02d}"
        path = vault / folder / f"{stem}.md"
        path.parent.mkdir(exist_ok=True)
        links = []
        for _ in range(random.randint(0, 5)):
            target_index = random.randrange(total)
            target = stems[target_index]
            style = random.random()
            if style < 0.6:
                links.append(f"[[{target}]]")
            elif style < 0.8:
                target_folder = f"pasta{target_index % 40:02d}"
                links.append(f"[[{target_folder}/{target}]]")
            else:
                links.append(f"[[{target}.md|alias]]")
        path.write_text(
            f"---\ntags: [t{i % 10}]\n---\n# {stem}\n" + " ".join(links) + "\n",
            encoding="utf-8",
        )

    conn = get_conn(tmp_path / "index.db")
    init_schema(conn)
    index_vault(conn, vault)

    started = time.perf_counter()
    result = graph.build_graph(conn)
    elapsed = time.perf_counter() - started
    print(
        f"\n[perf] build_graph 2000 notas: {elapsed * 1000:.1f} ms; "
        f"nodes={len(result['nodes'])}, edges={len(result['edges'])}"
    )
    assert len(result["nodes"]) == total
    assert result["truncated"] is False
    assert elapsed < 5.0

    started = time.perf_counter()
    local = graph.build_local_graph(conn, "pasta00/nota0000.md", 2)
    local_elapsed = time.perf_counter() - started
    print(
        f"[perf] build_local_graph depth=2: {local_elapsed * 1000:.1f} ms; "
        f"nodes={len(local['nodes'])}, edges={len(local['edges'])}"
    )
    assert local["nodes"]
    assert local_elapsed < 5.0
