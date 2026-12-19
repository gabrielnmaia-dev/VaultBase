from fastapi import APIRouter, Header, HTTPException, Query, Response

from app.api.schemas import (
    DatabaseCreate,
    DatabaseDetail,
    DatabaseRow,
    DatabaseRowCreate,
    DatabaseRowsResponse,
    DatabaseSummary,
)
from app.core.query import InvalidQueryError
from app.core.vault import UnsafePathError
from app.deps import DbConn, VaultPath
from app.services import databases

router = APIRouter(prefix="/databases", tags=["databases"])


@router.get("", response_model=list[DatabaseSummary])
def list_databases(conn: DbConn) -> list[dict]:
    return databases.list_databases(conn)


@router.post("", response_model=DatabaseDetail, status_code=201)
def create_database(
    payload: DatabaseCreate,
    response: Response,
    conn: DbConn,
    vault: VaultPath,
) -> dict:
    try:
        detail = databases.create_database(conn, vault, payload.model_dump())
    except UnsafePathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except InvalidQueryError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except databases.DatabaseAlreadyExists as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    response.headers["ETag"] = f'"{detail["version"]}"'
    return detail


# Subrotas declaradas antes de /{path:path} para não serem capturadas pelo coringa.
@router.get("/{path:path}/rows", response_model=DatabaseRowsResponse)
def get_database_rows(
    path: str,
    conn: DbConn,
    vault: VaultPath,
    view: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    filter: str | None = None,
    sort: str | None = None,
) -> dict:
    try:
        return databases.get_database_rows(
            conn,
            vault,
            path,
            view_id=view,
            limit=limit,
            offset=offset,
            filter_json=filter,
            sort_json=sort,
        )
    except UnsafePathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except InvalidQueryError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except databases.DatabaseHasErrors as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except databases.DatabaseNotFound as exc:
        raise HTTPException(status_code=404, detail="database não encontrada") from exc


@router.post("/{path:path}/rows", response_model=DatabaseRow, status_code=201)
def create_database_row(
    path: str,
    payload: DatabaseRowCreate,
    conn: DbConn,
    vault: VaultPath,
) -> dict:
    try:
        return databases.create_database_row(
            conn,
            vault,
            path,
            title=payload.title,
            props=payload.props,
            template=payload.template,
        )
    except UnsafePathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except InvalidQueryError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except databases.DatabaseHasErrors as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except databases.DatabaseNotFound as exc:
        raise HTTPException(status_code=404, detail="database não encontrada") from exc


@router.get("/{path:path}", response_model=DatabaseDetail)
def get_database(
    path: str, response: Response, conn: DbConn, vault: VaultPath
) -> dict:
    try:
        detail = databases.get_database(conn, vault, path)
    except UnsafePathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except databases.DatabaseNotFound as exc:
        raise HTTPException(status_code=404, detail="database não encontrada") from exc
    response.headers["ETag"] = f'"{detail["version"]}"'
    return detail


@router.put("/{path:path}", response_model=DatabaseDetail)
def update_database(
    path: str,
    payload: dict,
    response: Response,
    conn: DbConn,
    vault: VaultPath,
    if_match: str | None = Header(default=None, alias="If-Match"),
) -> dict:
    try:
        detail = databases.update_database(conn, vault, path, payload, if_match)
    except UnsafePathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except InvalidQueryError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except databases.DatabaseNotFound as exc:
        raise HTTPException(status_code=404, detail="database não encontrada") from exc
    except databases.PreconditionRequired as exc:
        raise HTTPException(status_code=428, detail=str(exc)) from exc
    except databases.VersionConflict as exc:
        raise HTTPException(status_code=412, detail=str(exc)) from exc
    response.headers["ETag"] = f'"{detail["version"]}"'
    return detail
