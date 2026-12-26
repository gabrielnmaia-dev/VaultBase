from fastapi import APIRouter, HTTPException

from app.api.schemas import FolderCreate, FolderResponse
from app.core.vault import UnsafePathError
from app.deps import VaultPath
from app.services import folders

router = APIRouter(prefix="/folders", tags=["folders"])


@router.get("", response_model=list[str])
def list_folders(vault: VaultPath) -> list[str]:
    return folders.list_folders(vault)


@router.post("", response_model=FolderResponse, status_code=201)
def create_folder(payload: FolderCreate, vault: VaultPath) -> dict:
    try:
        path = folders.create_folder(vault, payload.path)
    except UnsafePathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except folders.FolderAlreadyExists as exc:
        raise HTTPException(status_code=409, detail="pasta já existe") from exc
    return {"path": path}
