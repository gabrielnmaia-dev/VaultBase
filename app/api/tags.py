from fastapi import APIRouter

from app.deps import DbConn
from app.services import tags

router = APIRouter(tags=["tags"])


@router.get("/tags", response_model=list[str])
def list_tags(conn: DbConn) -> list[str]:
    return tags.list_tags(conn)
