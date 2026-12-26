from fastapi import APIRouter

from app.api.schemas import IndexResetResponse, IndexStatus, RebuildResponse
from app.deps import DbConn, VaultPath
from app.services import indexing

router = APIRouter(tags=["index"])


@router.post("/index/rebuild", response_model=RebuildResponse)
def rebuild(conn: DbConn, vault: VaultPath) -> dict:
    indexing.rebuild(conn, vault)
    return {"status": "ok"}


@router.get("/index/status", response_model=IndexStatus)
def index_status(conn: DbConn, vault: VaultPath) -> dict:
    return indexing.status(conn, vault)


@router.delete("/index", response_model=IndexResetResponse)
def reset_index(conn: DbConn, vault: VaultPath) -> dict:
    note_count = indexing.reset(conn, vault)
    return {"status": "ok", "note_count": note_count}
