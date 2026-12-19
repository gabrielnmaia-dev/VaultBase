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


class NotePropertiesPatch(BaseModel):
    set: dict[str, Any] = Field(default_factory=dict)
    unset: list[str] = Field(default_factory=list)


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
