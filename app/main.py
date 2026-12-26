import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.trustedhost import TrustedHostMiddleware

from app import config
from app.api import databases, folders, graph, health, index, notes, search, tags
from app.core.db import get_conn
from app.core.watcher import VaultEventHandler, make_observer
from app.security import add_token_authentication
from app.services import indexing

logger = logging.getLogger(__name__)


def build_lifespan(
    vault_path: Path,
    db_path: Path,
    start_watcher: bool,
    watcher_polling: bool,
):
    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        # Fonte da verdade é a vault: ao subir, o índice é reconstruído.
        conn = get_conn(db_path)
        try:
            indexing.rebuild(conn, vault_path)
        finally:
            conn.close()

        observer = None
        handler = None
        if start_watcher:
            handler = VaultEventHandler(vault_path, db_path)
            observer = make_observer(watcher_polling)
            observer.schedule(
                handler,
                str(vault_path),
                recursive=True,
            )
            observer.start()

        try:
            yield
        finally:
            if observer is not None:
                observer.stop()
                observer.join()
            if handler is not None:
                handler.close()

    return lifespan


def create_app(
    vault_path: str | Path | None = None,
    db_path: str | Path | None = None,
    start_watcher: bool | None = None,
    watcher_polling: bool | None = None,
    api_token: str | None = None,
) -> FastAPI:
    resolved_vault = (
        Path(vault_path).resolve() if vault_path is not None else config.VAULT_PATH
    )
    resolved_db = Path(db_path).resolve() if db_path is not None else config.DB_PATH
    # Lê o ambiente a cada create_app para os testes isolarem o token. O
    # parâmetro explícito permite ao sidecar passar o valor já validado.
    resolved_token = api_token if api_token is not None else os.getenv("API_TOKEN")
    if not resolved_token:
        logger.warning(
            "API_TOKEN não definido: autenticação desligada (modo dev/Docker)."
        )

    app = FastAPI(
        title="VaultBase",
        lifespan=build_lifespan(
            resolved_vault,
            resolved_db,
            config.WATCHER_ENABLED if start_watcher is None else start_watcher,
            config.WATCHER_POLLING if watcher_polling is None else watcher_polling,
        ),
    )
    app.state.vault_path = resolved_vault
    app.state.db_path = resolved_db

    add_token_authentication(app, resolved_token)
    # Adicionado por último para validar o Host antes da autenticação. O
    # sidecar só escuta loopback; dev/Docker usa estes mesmos hosts via proxy.
    app.add_middleware(
        TrustedHostMiddleware,
        allowed_hosts=["127.0.0.1", "localhost"],
    )

    app.include_router(health.router)
    app.include_router(notes.router)
    app.include_router(folders.router)
    app.include_router(tags.router)
    app.include_router(index.router)
    app.include_router(search.router)
    app.include_router(graph.router)
    app.include_router(databases.router)
    return app


app = create_app()
