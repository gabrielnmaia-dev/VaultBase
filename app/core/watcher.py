import logging
import sqlite3
from pathlib import Path

from watchdog.events import FileSystemEvent, FileSystemEventHandler
from watchdog.observers import Observer
from watchdog.observers.api import BaseObserver
from watchdog.observers.polling import PollingObserver

from app.core.db import get_conn
from app.core.indexer import index_note, remove_note

logger = logging.getLogger(__name__)


def make_observer(polling: bool = False) -> BaseObserver:
    # PollingObserver existe porque eventos de bind mount não chegam no
    # Docker Desktop do Mac de forma confiável.
    return PollingObserver(timeout=1.0) if polling else Observer()


class VaultEventHandler(FileSystemEventHandler):
    def __init__(self, vault: str | Path, db_path: str | Path):
        self.vault = Path(vault).resolve()
        self.db_path = Path(db_path)

    def _rel(self, path: str) -> str | None:
        try:
            rel = Path(path).resolve().relative_to(self.vault)
        except ValueError:
            return None
        if rel.suffix.lower() != ".md":
            return None
        if any(part.startswith(".") for part in rel.parts):
            return None
        return rel.as_posix()

    def _index(self, path: str) -> None:
        if self._rel(path) is None:
            return
        conn = get_conn(self.db_path)
        try:
            index_note(conn, self.vault, path)
        except (OSError, ValueError, sqlite3.Error) as exc:
            # Uma nota quebrada ou caminho inválido não pode derrubar o watcher.
            logger.warning("Falha ao reindexar %s: %s", path, exc)
        finally:
            conn.close()

    def _remove(self, path: str) -> None:
        rel = self._rel(path)
        if rel is None:
            return
        conn = get_conn(self.db_path)
        try:
            remove_note(conn, rel)
        except sqlite3.Error as exc:
            logger.warning("Falha ao remover %s do índice: %s", rel, exc)
        finally:
            conn.close()

    def on_created(self, event: FileSystemEvent) -> None:
        if not event.is_directory:
            self._index(event.src_path)

    def on_modified(self, event: FileSystemEvent) -> None:
        if not event.is_directory:
            self._index(event.src_path)

    def on_deleted(self, event: FileSystemEvent) -> None:
        if not event.is_directory:
            self._remove(event.src_path)

    def on_moved(self, event: FileSystemEvent) -> None:
        if event.is_directory:
            return
        self._remove(event.src_path)
        self._index(event.dest_path)
