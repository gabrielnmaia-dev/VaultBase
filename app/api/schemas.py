from pydantic import BaseModel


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
    tags: list[str]
    props: dict[str, str]
    links: list[str]


class Backlink(BaseModel):
    path: str
    title: str


class RebuildResponse(BaseModel):
    status: str


class SearchHit(BaseModel):
    path: str
    title: str
    snippet: str
    score: float
