from fastapi import APIRouter

from app.__version__ import __version__
from app.api.schemas import Health, VersionCheck
from app.services.updates import check_github_update

router = APIRouter(tags=["health"])


@router.get("/health", response_model=Health)
def health() -> dict:
    return {"status": "ok"}


@router.get("/version", response_model=dict)
def version() -> dict:
    """Expõe a versão única do VaultBase (mesma de package.json, tauri.conf.json,
    Cargo.toml e PKGBUILD)."""
    return {"version": __version__}


@router.get("/version/latest", response_model=VersionCheck | None)
def version_latest() -> dict[str, str] | None:
    """Verifica se há uma nova versão estável disponível no GitHub.

    Não há auto-update: apenas informa se há uma versão mais recente e
    onde baixá-la. Falhas de rede retornam null (sem derrubar a UI).
    """
    return check_github_update(__version__)
