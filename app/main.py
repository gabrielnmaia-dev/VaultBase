from pathlib import Path

from fastapi import FastAPI

from app import config
from app.api import health, index, notes, tags


def create_app(
    vault_path: str | Path | None = None,
    db_path: str | Path | None = None,
) -> FastAPI:
    app = FastAPI(title="VaultBase")
    app.state.vault_path = (
        Path(vault_path).resolve() if vault_path is not None else config.VAULT_PATH
    )
    app.state.db_path = (
        Path(db_path).resolve() if db_path is not None else config.DB_PATH
    )

    app.include_router(health.router)
    app.include_router(notes.router)
    app.include_router(tags.router)
    app.include_router(index.router)
    return app


app = create_app()
