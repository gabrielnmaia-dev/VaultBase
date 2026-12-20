from fastapi.testclient import TestClient
from watchdog.events import FileDeletedEvent, FileModifiedEvent, FileMovedEvent
from watchdog.observers import Observer
from watchdog.observers.polling import PollingObserver

from app.core.db import get_conn, init_schema
from app.core.indexer import index_note
from app.core.watcher import VaultEventHandler, make_observer
from app.main import create_app


def make_conn(tmp_path):
    conn = get_conn(tmp_path / "index.db")
    init_schema(conn)
    return conn


def test_make_observer_selects_polling_variant():
    assert isinstance(make_observer(False), Observer)
    assert isinstance(make_observer(True), PollingObserver)


def test_handler_indexes_modified_markdown(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    note = vault / "nota.md"
    note.write_text("# Nota\n", encoding="utf-8")
    conn = make_conn(tmp_path)
    handler = VaultEventHandler(vault, tmp_path / "index.db", debounce_seconds=0)

    handler.on_modified(FileModifiedEvent(str(note)))

    assert [row["path"] for row in conn.execute("SELECT path FROM notes")] == [
        "nota.md"
    ]


def test_handler_ignores_hidden_and_non_markdown(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    (vault / ".trash").mkdir()
    hidden = vault / ".trash" / "velha.md"
    hidden.write_text("# Velha\n", encoding="utf-8")
    other = vault / "nota.txt"
    other.write_text("texto\n", encoding="utf-8")
    conn = make_conn(tmp_path)
    handler = VaultEventHandler(vault, tmp_path / "index.db", debounce_seconds=0)

    handler.on_modified(FileModifiedEvent(str(hidden)))
    handler.on_modified(FileModifiedEvent(str(other)))

    assert conn.execute("SELECT COUNT(*) FROM notes").fetchone()[0] == 0


def test_handler_removes_deleted_note(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    note = vault / "nota.md"
    note.write_text("# Nota\n", encoding="utf-8")
    conn = make_conn(tmp_path)
    index_note(conn, vault, note)
    handler = VaultEventHandler(vault, tmp_path / "index.db", debounce_seconds=0)

    note.unlink()
    handler.on_deleted(FileDeletedEvent(str(note)))

    assert conn.execute("SELECT COUNT(*) FROM notes").fetchone()[0] == 0


def test_handler_reindexes_stale_deleted_event_when_file_still_exists(tmp_path):
    """os.replace no Windows pode emitir delete+create para o mesmo caminho."""
    vault = tmp_path / "vault"
    vault.mkdir()
    note = vault / "nota.md"
    note.write_text("# Nota\n", encoding="utf-8")
    conn = make_conn(tmp_path)
    index_note(conn, vault, note)
    handler = VaultEventHandler(vault, tmp_path / "index.db", debounce_seconds=0)

    handler.on_deleted(FileDeletedEvent(str(note)))

    assert [row["path"] for row in conn.execute("SELECT path FROM notes")] == [
        "nota.md"
    ]


def test_handler_moves_note_in_index(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    old = vault / "antiga.md"
    new = vault / "nova.md"
    old.write_text("# Antiga\n", encoding="utf-8")
    conn = make_conn(tmp_path)
    index_note(conn, vault, old)
    old.rename(new)
    handler = VaultEventHandler(vault, tmp_path / "index.db", debounce_seconds=0)

    handler.on_moved(FileMovedEvent(str(old), str(new)))

    assert [row["path"] for row in conn.execute("SELECT path FROM notes")] == [
        "nova.md"
    ]


def test_lifespan_reindexes_on_startup(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    (vault / "nota.md").write_text("# Nota\n", encoding="utf-8")
    app = create_app(
        vault_path=vault,
        db_path=tmp_path / "index.db",
        start_watcher=False,
    )

    with TestClient(app, base_url="http://127.0.0.1") as client:
        response = client.get("/notes")

    assert response.status_code == 200
    assert [note["path"] for note in response.json()] == ["nota.md"]
