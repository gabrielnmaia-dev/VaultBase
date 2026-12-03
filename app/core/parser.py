import re
from pathlib import Path

import frontmatter
import yaml

# Captura só o alvo: para em "|" (alias) e "#" (seção), como o Obsidian.
LINK_RE = re.compile(r"\[\[([^\]|#\n]+)")


class ParseError(ValueError):
    """Nota com frontmatter/YAML inválido."""


def _normalize_tags(raw: object) -> list[str]:
    if raw is None:
        return []
    if isinstance(raw, str):
        parts: list[object] = raw.split(",")
    elif isinstance(raw, (list, tuple, set)):
        parts = list(raw)
    else:
        parts = [raw]
    return [str(tag).strip() for tag in parts if str(tag).strip()]


def parse_note(path: str | Path) -> dict:
    try:
        post = frontmatter.loads(Path(path).read_text(encoding="utf-8"))
    except (yaml.YAMLError, UnicodeDecodeError) as exc:
        # O indexador captura ParseError e segue com as outras notas.
        raise ParseError(f"frontmatter inválido em {path}") from exc

    meta = dict(post.metadata)
    body = post.content.strip()
    links = list(
        dict.fromkeys(
            match.group(1).strip()
            for match in LINK_RE.finditer(body)
            if match.group(1).strip()
        )
    )

    return {
        "title": str(meta.get("title") or Path(path).stem),
        "tags": _normalize_tags(meta.get("tags")),
        "meta": meta,
        "content": body,
        "links": links,
    }
