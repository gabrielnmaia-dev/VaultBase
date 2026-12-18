from typing import Annotated

from fastapi import APIRouter, HTTPException, Query

from app.api.schemas import GraphResponse
from app.core.vault import UnsafePathError
from app.deps import DbConn, VaultPath
from app.services import graph as graph_service
from app.services.notes import NoteNotFound

router = APIRouter(prefix="/graph", tags=["graph"])


@router.get("", response_model=GraphResponse)
def get_graph(
    conn: DbConn,
    tag: str | None = None,
    folder: str | None = None,
    include_unresolved: bool = False,
    include_orphans: bool = True,
    max_nodes: Annotated[int, Query(ge=1, le=10000)] = 2000,
) -> dict:
    return graph_service.get_graph(
        conn,
        tag=tag,
        folder=folder,
        include_unresolved=include_unresolved,
        include_orphans=include_orphans,
        max_nodes=max_nodes,
    )


@router.get("/local", response_model=GraphResponse)
def get_local_graph(
    conn: DbConn,
    vault: VaultPath,
    path: Annotated[str, Query(min_length=1)],
    depth: Annotated[int, Query(ge=1, le=3)] = 1,
) -> dict:
    try:
        return graph_service.get_local_graph(conn, vault, path, depth)
    except UnsafePathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except NoteNotFound as exc:
        raise HTTPException(status_code=404, detail="nota não encontrada") from exc
