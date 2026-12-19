from fastapi import APIRouter

from app import __version__
from app.api.schemas import Health

router = APIRouter(tags=["health"])


@router.get("/health", response_model=Health)
def health() -> dict:
    return {"status": "ok"}


@router.get("/version", response_model=dict)
def version() -> dict:
    """Expõe a versão única do VaultBase (mesma de package.json, tauri.conf.json,
    Cargo.toml e PKGBUILD)."""
    return {"version": __version__}
