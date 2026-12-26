import io
import re
from collections.abc import Iterable, Mapping
from typing import Any

from ruamel.yaml import YAML
from ruamel.yaml.comments import CommentedMap, CommentedSeq
from ruamel.yaml.scalarstring import DoubleQuotedScalarString

# Regex que reconhece frontmatter YAML delimitado por --- no início do arquivo,
# preservando exatamente o tipo de quebra de linha (\r\n ou \n) e o corpo.
_FRONTMATTER_RE = re.compile(
    r"\A---(\r?\n)(.*?)\r?\n---(\r?\n|\Z)",
    re.DOTALL,
)
_EMPTY_FRONTMATTER_RE = re.compile(r"\A---(\r?\n)---(\r?\n|\Z)")
_WIKILINK_RE = re.compile(r"^\[\[[^\]\n]+\]\]$")


def _make_yaml() -> YAML:
    yaml = YAML(typ="rt")
    yaml.preserve_quotes = True
    yaml.width = 4096
    yaml.indent(mapping=2, sequence=4, offset=2)
    return yaml


def _prepare_value(value: Any) -> Any:
    """Normaliza valores para YAML seguro: wikilinks sempre entre aspas."""
    if isinstance(value, str):
        if _WIKILINK_RE.match(value.strip()):
            return DoubleQuotedScalarString(value.strip())
        return value
    if isinstance(value, list):
        seq = CommentedSeq()
        for item in value:
            seq.append(_prepare_value(item))
        return seq
    if isinstance(value, Mapping):
        mapping = CommentedMap()
        for k, v in value.items():
            mapping[k] = _prepare_value(v)
        return mapping
    return value


def _dump_yaml(yaml: YAML, data: Any, line_ending: str = "\n") -> str:
    buf = io.StringIO()
    yaml.dump(data, buf)
    text = buf.getvalue()
    if line_ending != "\n":
        text = text.replace("\n", line_ending)
    return text


def _split_frontmatter(raw_text: str) -> tuple[str, str, str, bool]:
    """Retorna (yaml_text, body, line_ending, had_frontmatter)."""
    empty_match = _EMPTY_FRONTMATTER_RE.match(raw_text)
    if empty_match:
        eol = empty_match.group(1)
        return "", raw_text[empty_match.end() :], eol, True

    match = _FRONTMATTER_RE.match(raw_text)
    if match:
        eol = match.group(1)
        return match.group(2), raw_text[match.end() :], eol, True

    eol = "\r\n" if "\r\n" in raw_text else "\n"
    return "", raw_text, eol, False


def split_note_document(raw_text: str) -> tuple[str, str]:
    """Separa o prefixo exato (frontmatter, se houver) do corpo Markdown."""
    _yaml_text, body, _eol, _had_frontmatter = _split_frontmatter(raw_text)
    prefix = raw_text[: len(raw_text) - len(body)]
    return prefix, body


def update_frontmatter(
    raw_text: str,
    updates: Mapping[str, Any],
    unset: Iterable[str] = (),
) -> str:
    """Atualiza o frontmatter YAML preservando comentários, ordem e corpo."""
    yaml_text, body, eol, had_frontmatter = _split_frontmatter(raw_text)
    yaml = _make_yaml()

    if yaml_text.strip():
        loaded = yaml.load(yaml_text)
        data = loaded if isinstance(loaded, CommentedMap) else CommentedMap()
    else:
        data = CommentedMap()

    for key in unset:
        data.pop(key, None)

    for key, value in updates.items():
        data[key] = _prepare_value(value)

    if not data and not had_frontmatter:
        return body

    dumped = _dump_yaml(yaml, data, line_ending=eol).rstrip("\r\n")
    if dumped:
        return f"---{eol}{dumped}{eol}---{eol}{body}"
    return f"---{eol}---{eol}{body}"


def update_note_content(
    raw_text: str,
    updates: Mapping[str, Any],
    body: str,
) -> str:
    """Atualiza o frontmatter e substitui o corpo da nota, preservando
    comentários, ordem e tipo de quebra de linha (CRLF ou LF).

    Usado pelos testes de round-trip YAML da API.
    """
    _, _, eol, had_frontmatter = _split_frontmatter(raw_text)
    yaml_text, _, _, _ = _split_frontmatter(raw_text)
    yaml = _make_yaml()

    if yaml_text.strip():
        loaded = yaml.load(yaml_text)
        data = loaded if isinstance(loaded, CommentedMap) else CommentedMap()
    else:
        data = CommentedMap()

    for key, value in updates.items():
        data[key] = _prepare_value(value)

    dumped = _dump_yaml(yaml, data, line_ending=eol).rstrip("\r\n")

    if dumped:
        frontmatter = f"---{eol}{dumped}{eol}---{eol}"
    elif had_frontmatter:
        frontmatter = f"---{eol}---{eol}"
    else:
        frontmatter = ""

    if body:
        if not body.endswith(eol):
            body = body + eol
        return frontmatter + body
    return frontmatter


def render_note(
    raw_text: str | None,
    *,
    title: str,
    tags: list[str],
    body: str,
    updates: Mapping[str, Any] | None = None,
    unset: Iterable[str] = (),
) -> str:
    """Monta o Markdown completo de uma nota (frontmatter + corpo).

    Preserva o YAML existente (comentários e ordem) ao atualizar, e define
    sempre `title` e `tags` a partir do payload de escrita. Usado pela criação
    e pela atualização de notas da API.
    """
    base = raw_text or ""
    yaml_text, _old_body, eol, had_frontmatter = _split_frontmatter(base)
    yaml = _make_yaml()

    if yaml_text.strip():
        loaded = yaml.load(yaml_text)
        data = loaded if isinstance(loaded, CommentedMap) else CommentedMap()
    else:
        data = CommentedMap()

    for key in unset:
        data.pop(key, None)
    for key, value in (updates or {}).items():
        data[key] = _prepare_value(value)
    data["title"] = title
    data["tags"] = _prepare_value(list(tags))

    dumped = _dump_yaml(yaml, data, line_ending=eol).rstrip("\r\n")
    normalized_body = body.strip("\r\n")
    if normalized_body:
        normalized_body += eol

    if dumped:
        frontmatter = f"---{eol}{dumped}{eol}---{eol}"
    elif had_frontmatter:
        frontmatter = f"---{eol}---{eol}"
    else:
        frontmatter = ""
    return frontmatter + normalized_body


def load_yaml_roundtrip(raw_text: str) -> Any:
    """Carrega YAML usando ruamel.yaml em modo round-trip."""
    yaml = _make_yaml()
    return yaml.load(raw_text)


def _merge_roundtrip(existing: Any, updated: Any) -> Any:
    """Atualiza recursivamente um CommentedMap preservando comentários existentes."""
    if isinstance(existing, CommentedMap) and isinstance(updated, Mapping):
        for key in list(existing.keys()):
            if key not in updated:
                del existing[key]
        for key, value in updated.items():
            if key in existing:
                existing[key] = _merge_roundtrip(existing[key], value)
            else:
                existing[key] = _prepare_value(value)
        return existing
    return _prepare_value(updated)


def dump_vbase_roundtrip(existing_text: str | None, new_data: Mapping[str, Any]) -> str:
    """Grava definição .vbase preservando comentários do arquivo anterior."""
    yaml = _make_yaml()
    if existing_text and existing_text.strip():
        try:
            current = yaml.load(existing_text)
        except Exception:
            current = None
        if isinstance(current, CommentedMap):
            merged = _merge_roundtrip(current, new_data)
            return _dump_yaml(yaml, merged)
    return _dump_yaml(yaml, _prepare_value(dict(new_data)))
