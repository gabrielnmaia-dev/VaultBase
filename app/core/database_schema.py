from typing import Any, Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

PropertyType = Literal[
    "text",
    "number",
    "checkbox",
    "date",
    "select",
    "multi_select",
    "url",
    "relation",
    "list",
]

ViewType = Literal["table", "board", "calendar"]
SortDir = Literal["asc", "desc"]


class DatabaseSource(BaseModel):
    model_config = ConfigDict(extra="forbid")

    folder: str | None = None
    where: dict[str, Any] = Field(default_factory=dict)


class PropertyDefinition(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: PropertyType
    options: list[str] = Field(default_factory=list)
    target: str | None = None


class SortRule(BaseModel):
    model_config = ConfigDict(extra="forbid")

    prop: str
    dir: SortDir = "asc"


class ViewDefinition(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    name: str
    type: ViewType
    columns: list[str] | None = None
    sort: list[SortRule] = Field(default_factory=list)
    filter: dict[str, Any] | None = None
    group_by: str | None = None
    date_prop: str | None = None

    @model_validator(mode="after")
    def validate_view_requirements(self) -> "ViewDefinition":
        if not self.id.strip():
            raise ValueError("id da view não pode ser vazio")
        if self.type == "board" and not self.group_by:
            raise ValueError(
                f"view board '{self.id}' exige o campo 'group_by'"
            )
        if self.type == "calendar" and not self.date_prop:
            raise ValueError(
                f"view calendar '{self.id}' exige o campo 'date_prop'"
            )
        return self


class DatabaseDefinition(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    source: DatabaseSource = Field(default_factory=DatabaseSource)
    properties: dict[str, PropertyDefinition] = Field(default_factory=dict)
    views: list[ViewDefinition] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_unique_views(self) -> "DatabaseDefinition":
        seen: set[str] = set()
        for view in self.views:
            if view.id in seen:
                raise ValueError(f"id de view duplicado: '{view.id}'")
            seen.add(view.id)
        return self


def format_validation_errors(exc: ValidationError) -> list[str]:
    messages: list[str] = []
    for err in exc.errors():
        loc = ".".join(str(part) for part in err.get("loc", ()))
        msg = err.get("msg", "erro de validação")
        messages.append(f"{loc}: {msg}" if loc else msg)
    return messages


def parse_database_yaml(
    raw_text: str, default_name: str
) -> tuple[DatabaseDefinition | None, list[str]]:
    """Lê e valida um arquivo .vbase; nunca levanta exceção de YAML/schema."""
    try:
        loaded = yaml.safe_load(raw_text)
    except yaml.YAMLError as exc:
        return None, [f"YAML inválido: {exc}"]

    if loaded is None:
        loaded = {}
    if not isinstance(loaded, dict):
        return None, ["a definição da database deve ser um objeto YAML"]

    data = dict(loaded)
    if not data.get("name"):
        data["name"] = default_name

    try:
        definition = DatabaseDefinition.model_validate(data)
    except ValidationError as exc:
        return None, format_validation_errors(exc)

    return definition, []
