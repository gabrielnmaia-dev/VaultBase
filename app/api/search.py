from typing import Annotated

from fastapi import APIRouter, Query

from app.api.schemas import SearchHit
from app.deps import DbConn
from app.services import search as search_service

router = APIRouter(prefix="/search", tags=["search"])


@router.get("", response_model=list[SearchHit])
def search(
    conn: DbConn,
    q: Annotated[str, Query(min_length=1)],
    tag: str | None = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[dict]:
    return search_service.search(conn, q, tag=tag, limit=limit, offset=offset)
