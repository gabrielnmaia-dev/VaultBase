import re
from pathlib import Path

import frontmatter
import yaml

# Captura só o alvo: para em "|" (alias) e "#" (seção), como o Obsidian.
# Aceita caminhos de pasta (ex.: [[pasta/Nota]]): "/" não está excluído.
LINK_RE = re.compile(r"\[\[([^\]|#\n]+)")

# Blocos de código cercados (``` ... ```): links neles não são wiki-links reais.
CODE_FENCE_RE = re.compile(r"```[\s\S]*?```")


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


def _strip_code_blocks(text: str) -> str:
    """Remove blocos de código cercados para não indexar links neles."""
    return CODE_FENCE_RE.sub("", text)


def parse_note(path: str | Path) -> dict:
    try:
        post = frontmatter.loads(Path(path).read_text(encoding="utf-8"))
    except (yaml.YAMLError, UnicodeDecodeError) as exc:
        # O indexador captura ParseError e segue com as outras notas.
        raise ParseError(f"frontmatter inválido em {path}") from exc

    meta = dict(post.metadata)
    body = post.content.strip()
    # Links são extraídos do corpo sem blocos de código, mas o conteúdo
    # armazenado no índice mantém o corpo original.
    body_sem_codigo = _strip_code_blocks(body)
    links = list(
        dict.fromkeys(
            match.group(1).strip()
            for match in LINK_RE.finditer(body_sem_codigo)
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
