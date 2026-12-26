from typing import Any

from pydantic import BaseModel, Field


class Health(BaseModel):
    status: str


class NoteSummary(BaseModel):
    path: str
    title: str
    updated_at: float


class NoteDetail(BaseModel):
    path: str
    title: str
    body: str
    updated_at: float
    version: str
    tags: list[str]
    props: dict[str, str]
    links: list[str]


class NoteCreate(BaseModel):
    path: str | None = None
    title: str
    folder: str | None = None
    body: str = ""
    tags: list[str] = Field(default_factory=list)


class NoteUpdate(BaseModel):
    title: str
    body: str
    tags: list[str] = Field(default_factory=list)
    set: dict[str, Any] = Field(default_factory=dict)
    unset: list[str] = Field(default_factory=list)


class NotePropertiesPatch(BaseModel):
    set: dict[str, Any] = Field(default_factory=dict)
    unset: list[str] = Field(default_factory=list)


class NoteCreate(BaseModel):
    title: str
    body: str = ""
    tags: list[str] = Field(default_factory=list)
    path: str | None = None
    folder: str | None = None


class NoteUpdate(BaseModel):
    title: str
    body: str
    tags: list[str] = Field(default_factory=list)
    set: dict[str, Any] = Field(default_factory=dict)
    unset: list[str] = Field(default_factory=list)


class Backlink(BaseModel):
    path: str
    title: str


class MoveNoteRequest(BaseModel):
    new_path: str
    dry_run: bool = False
    update_links: bool = True
    new_title: str | None = None


class LinkUpdate(BaseModel):
    path: str
    title: str
    replacements: int


class NoteMoveResponse(BaseModel):
    dry_run: bool
    from_path: str
    to_path: str
    updated_links: list[LinkUpdate]
    note: NoteDetail | None


class TrashResponse(BaseModel):
    status: str
    from_path: str
    trash_path: str


class FolderCreate(BaseModel):
    path: str


class FolderResponse(BaseModel):
    path: str


class IndexStatus(BaseModel):
    vault_path: str
    note_count: int
    folder_count: int
    database_count: int
    tag_count: int
    link_count: int
    last_rebuild_at: float | None
    last_rebuild_ok: bool


class IndexResetResponse(BaseModel):
    status: str
    note_count: int


class VersionCheck(BaseModel):
    current: str
    latest: str
    url: str
    name: str
    body: str


class RebuildResponse(BaseModel):
    status: str


class SearchHit(BaseModel):
    path: str
    title: str
    snippet: str
    score: float


class GraphNode(BaseModel):
    id: str
    title: str
    tags: list[str]
    degree: int
    resolved: bool


class GraphEdge(BaseModel):
    source: str
    target: str


class GraphResponse(BaseModel):
    nodes: list[GraphNode]
    edges: list[GraphEdge]
    truncated: bool


class DatabaseSummary(BaseModel):
    path: str
    name: str
    has_errors: bool
    errors: list[str]
    updated_at: float
    views_count: int


class DatabaseDetail(BaseModel):
    path: str
    name: str
    version: str
    definition: dict[str, Any] | None
    errors: list[str]
    updated_at: float


class DatabaseCreate(BaseModel):
    path: str
    name: str
    source: dict[str, Any] = Field(default_factory=dict)
    properties: dict[str, Any] = Field(default_factory=dict)
    views: list[dict[str, Any]] = Field(default_factory=list)


class DatabaseCellValue(BaseModel):
    value: Any = None
    type: str
    valid: bool


class DatabaseRow(BaseModel):
    path: str
    title: str
    version: str
    props: dict[str, DatabaseCellValue]


class DatabaseGroup(BaseModel):
    key: str
    label: str
    count: int
    rows: list[DatabaseRow]


class DatabaseRowsResponse(BaseModel):
    rows: list[DatabaseRow]
    total: int
    groups: list[DatabaseGroup] | None = None


class DatabaseRowCreate(BaseModel):
    title: str
    props: dict[str, Any] = Field(default_factory=dict)
    template: str | None = None
    view: str | None = None
