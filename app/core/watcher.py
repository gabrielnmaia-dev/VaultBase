import logging
import sqlite3
import threading
from pathlib import Path

from watchdog.events import FileSystemEvent, FileSystemEventHandler
from watchdog.observers import Observer
from watchdog.observers.api import BaseObserver
from watchdog.observers.polling import PollingObserver

from app.core.db import get_conn
from app.core.indexer import (
    index_database,
    index_note,
    remove_database,
    remove_note,
)

logger = logging.getLogger(__name__)

# Janela de debounce em segundos: eventos rápidos para o mesmo caminho são
# coalescados em um único reindex, evitando regravar o índice a cada tecla.
DEBOUNCE_SECONDS = 0.5


def make_observer(polling: bool = False) -> BaseObserver:
    # PollingObserver existe porque eventos de bind mount não chegam no
    # Docker Desktop do Mac de forma confiável.
    return PollingObserver(timeout=1.0) if polling else Observer()


class VaultEventHandler(FileSystemEventHandler):
    def __init__(
        self,
        vault: str | Path,
        db_path: str | Path,
        debounce_seconds: float = DEBOUNCE_SECONDS,
    ):
        self.vault = Path(vault).resolve()
        self.db_path = Path(db_path)
        self.debounce_seconds = debounce_seconds
        # Conexão própria e de longa duração: o watcher não abre/fecha uma
        # conexão por evento, o que reduz pressão sobre o SQLite e evita
        # "database is locked" em concorrência com o endpoint de rebuild.
        # check_same_thread=False porque os timers de debounce rodam em threads
        # próprias; _db_lock serializa o uso da conexão entre elas.
        self._conn = get_conn(self.db_path, check_same_thread=False)
        self._db_lock = threading.Lock()
        # Um timer de debounce por caminho relativo, para coalescer eventos.
        self._timers: dict[str, threading.Timer] = {}
        self._lock = threading.Lock()

    def close(self) -> None:
        """Cancela timers pendentes e fecha a conexão própria do banco."""
        with self._lock:
            for timer in self._timers.values():
                timer.cancel()
            self._timers.clear()
        self._conn.close()

    def _rel(self, path: str) -> str | None:
        try:
            rel = Path(path).resolve().relative_to(self.vault)
        except ValueError:
            return None
        if rel.suffix.lower() not in {".md", ".vbase"}:
            return None
        if any(part.startswith(".") for part in rel.parts):
            return None
        return rel.as_posix()

    def _schedule_index(self, path: str) -> None:
        rel = self._rel(path)
        if rel is None:
            return
        if self.debounce_seconds <= 0:
            # Testes usam debounce 0 para indexar de forma síncrona.
            self._do_index(rel)
            return
        with self._lock:
            # Cancela o timer anterior para o mesmo caminho (debounce).
            existing = self._timers.pop(rel, None)
            if existing is not None:
                existing.cancel()
            timer = threading.Timer(self.debounce_seconds, self._do_index, args=[rel])
            self._timers[rel] = timer
            timer.start()

    def _do_index(self, rel: str) -> None:
        with self._lock:
            self._timers.pop(rel, None)
        try:
            with self._db_lock:
                if rel.lower().endswith(".vbase"):
                    index_database(self._conn, self.vault, rel)
                else:
                    index_note(self._conn, self.vault, rel)
        except (OSError, ValueError, sqlite3.Error) as exc:
            # Uma nota ou database quebrada não pode derrubar o watcher.
            logger.warning("Falha ao reindexar %s: %s", rel, exc)

    def _remove(self, path: str) -> None:
        rel = self._rel(path)
        if rel is None:
            return
        # No Windows, os.replace usado na escrita atômica pode emitir um evento
        # de deleção para o destino mesmo com o arquivo final já no lugar. Se o
        # caminho ainda existe, remover do índice deixaria a nota "sumida" até
        # o próximo rebuild; reindexar é a ação correta nesse caso.
        if Path(path).exists():
            self._schedule_index(path)
            return
        try:
            with self._db_lock:
                if rel.lower().endswith(".vbase"):
                    remove_database(self._conn, rel)
                else:
                    remove_note(self._conn, rel)
        except sqlite3.Error as exc:
            logger.warning("Falha ao remover %s do índice: %s", rel, exc)

    def on_created(self, event: FileSystemEvent) -> None:
        if not event.is_directory:
            self._schedule_index(event.src_path)

    def on_modified(self, event: FileSystemEvent) -> None:
        if not event.is_directory:
            self._schedule_index(event.src_path)

    def on_deleted(self, event: FileSystemEvent) -> None:
        if not event.is_directory:
            self._remove(event.src_path)

    def on_moved(self, event: FileSystemEvent) -> None:
        if event.is_directory:
            return
        self._remove(event.src_path)
        self._schedule_index(event.dest_path)
