from fastapi import APIRouter, HTTPException

from app.api.schemas import Backlink, NoteDetail, NoteSummary
from app.core.vault import UnsafePathError
from app.deps import DbConn, VaultPath
from app.services import notes

router = APIRouter(prefix="/notes", tags=["notes"])


@router.get("", response_model=list[NoteSummary])
def list_notes(conn: DbConn, tag: str | None = None) -> list[dict]:
    return [dict(row) for row in notes.list_notes(conn, tag)]


# Declarado antes de /{path:path} para o parâmetro coringa não engolir "backlinks".
@router.get("/{path:path}/backlinks", response_model=list[Backlink])
def get_backlinks(path: str, conn: DbConn, vault: VaultPath) -> list[dict]:
    try:
        return [dict(row) for row in notes.get_backlinks(conn, vault, path)]
    except UnsafePathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except notes.NoteNotFound as exc:
        raise HTTPException(status_code=404, detail="nota não encontrada") from exc


@router.get("/{path:path}", response_model=NoteDetail)
def get_note(path: str, conn: DbConn, vault: VaultPath) -> dict:
    try:
        return notes.get_note(conn, vault, path)
    except UnsafePathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except notes.NoteNotFound as exc:
        raise HTTPException(status_code=404, detail="nota não encontrada") from exc
