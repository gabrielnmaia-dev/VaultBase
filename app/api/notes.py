from fastapi import APIRouter, Header, HTTPException, Response

from app.api.schemas import (
    Backlink,
    MoveNoteRequest,
    NoteCreate,
    NoteDetail,
    NoteMoveResponse,
    NotePropertiesPatch,
    NoteSummary,
    NoteUpdate,
    TrashResponse,
)
from app.core.vault import UnsafePathError
from app.deps import DbConn, VaultPath
from app.services import notes

router = APIRouter(prefix="/notes", tags=["notes"])


@router.get("", response_model=list[NoteSummary])
def list_notes(conn: DbConn, tag: str | None = None) -> list[dict]:
    return [dict(row) for row in notes.list_notes(conn, tag)]


@router.post("", response_model=NoteDetail, status_code=201)
def create_note(
    payload: NoteCreate,
    response: Response,
    conn: DbConn,
    vault: VaultPath,
) -> dict:
    try:
        detail = notes.create_note(
            conn,
            vault,
            title=payload.title,
            body=payload.body,
            tags=payload.tags,
            path=payload.path,
            folder=payload.folder,
        )
    except UnsafePathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except notes.NoteAlreadyExists as exc:
        raise HTTPException(status_code=409, detail="nota já existe") from exc
    response.headers["ETag"] = f'"{detail["version"]}"'
    return detail


@router.put("/{path:path}", response_model=NoteDetail)
def update_note(
    path: str,
    payload: NoteUpdate,
    response: Response,
    conn: DbConn,
    vault: VaultPath,
    if_match: str | None = Header(default=None, alias="If-Match"),
) -> dict:
    try:
        detail = notes.update_note(
            conn,
            vault,
            path,
            title=payload.title,
            body=payload.body,
            tags=payload.tags,
            updates=payload.set,
            unset=payload.unset,
            if_match=if_match,
        )
    except UnsafePathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except notes.NoteNotFound as exc:
        raise HTTPException(status_code=404, detail="nota não encontrada") from exc
    except notes.PreconditionRequired as exc:
        raise HTTPException(status_code=428, detail=str(exc)) from exc
    except notes.VersionConflict as exc:
        raise HTTPException(status_code=412, detail=str(exc)) from exc
    response.headers["ETag"] = f'"{detail["version"]}"'
    return detail


# Declarados antes de /{path:path} para o parâmetro coringa não engolir subrotas.
@router.patch("/{path:path}/properties", response_model=NoteDetail)
def patch_note_properties(
    path: str,
    payload: NotePropertiesPatch,
    response: Response,
    conn: DbConn,
    vault: VaultPath,
    if_match: str | None = Header(default=None, alias="If-Match"),
) -> dict:
    try:
        detail = notes.patch_note_properties(
            conn,
            vault,
            path,
            updates=payload.set,
            unset=payload.unset,
            if_match=if_match,
        )
    except UnsafePathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except notes.NoteNotFound as exc:
        raise HTTPException(status_code=404, detail="nota não encontrada") from exc
    except notes.PreconditionRequired as exc:
        raise HTTPException(status_code=428, detail=str(exc)) from exc
    except notes.VersionConflict as exc:
        raise HTTPException(status_code=412, detail=str(exc)) from exc
    response.headers["ETag"] = f'"{detail["version"]}"'
    return detail


@router.post("/{path:path}/move", response_model=NoteMoveResponse)
def move_note(
    path: str,
    payload: MoveNoteRequest,
    response: Response,
    conn: DbConn,
    vault: VaultPath,
    if_match: str | None = Header(default=None, alias="If-Match"),
) -> dict:
    try:
        result = notes.move_note(
            conn,
            vault,
            path,
            new_path=payload.new_path,
            dry_run=payload.dry_run,
            update_links=payload.update_links,
            new_title=payload.new_title,
            if_match=if_match,
        )
    except UnsafePathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except notes.InvalidMoveTarget as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except notes.NoteNotFound as exc:
        raise HTTPException(status_code=404, detail="nota não encontrada") from exc
    except notes.NoteAlreadyExists as exc:
        raise HTTPException(status_code=409, detail="nota já existe") from exc
    except notes.PreconditionRequired as exc:
        raise HTTPException(status_code=428, detail=str(exc)) from exc
    except notes.VersionConflict as exc:
        raise HTTPException(status_code=412, detail=str(exc)) from exc
    if result["note"] is not None:
        response.headers["ETag"] = f'"{result["note"]["version"]}"'
    return result


@router.delete("/{path:path}", response_model=TrashResponse)
def delete_note(
    path: str,
    conn: DbConn,
    vault: VaultPath,
    if_match: str | None = Header(default=None, alias="If-Match"),
) -> dict:
    try:
        return notes.delete_note(conn, vault, path, if_match=if_match)
    except UnsafePathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except notes.NoteNotFound as exc:
        raise HTTPException(status_code=404, detail="nota não encontrada") from exc
    except notes.PreconditionRequired as exc:
        raise HTTPException(status_code=428, detail=str(exc)) from exc
    except notes.VersionConflict as exc:
        raise HTTPException(status_code=412, detail=str(exc)) from exc


@router.get("/{path:path}/backlinks", response_model=list[Backlink])
def get_backlinks(path: str, conn: DbConn, vault: VaultPath) -> list[dict]:
    try:
        return [dict(row) for row in notes.get_backlinks(conn, vault, path)]
    except UnsafePathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except notes.NoteNotFound as exc:
        raise HTTPException(status_code=404, detail="nota não encontrada") from exc


@router.get("/{path:path}", response_model=NoteDetail)
def get_note(path: str, response: Response, conn: DbConn, vault: VaultPath) -> dict:
    try:
        detail = notes.get_note(conn, vault, path)
    except UnsafePathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except notes.NoteNotFound as exc:
        raise HTTPException(status_code=404, detail="nota não encontrada") from exc
    response.headers["ETag"] = f'"{detail["version"]}"'
    return detail
