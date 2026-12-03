from fastapi import APIRouter

from app.api.schemas import RebuildResponse
from app.deps import DbConn, VaultPath
from app.services import indexing

router = APIRouter(tags=["index"])


@router.post("/index/rebuild", response_model=RebuildResponse)
def rebuild(conn: DbConn, vault: VaultPath) -> dict:
    indexing.rebuild(conn, vault)
    return {"status": "ok"}
