import json
import re
from collections.abc import Sequence
from datetime import date, datetime
from typing import Any
from urllib.parse import urlparse

VALID_PROP_TYPES = frozenset(
    {
        "text",
        "number",
        "checkbox",
        "date",
        "select",
        "multi_select",
        "url",
        "relation",
        "list",
    }
)

_WIKILINK_RE = re.compile(r"^\[\[([^\]|#\n]+)(?:[|#][^\]\n]*)?\]\]$")
_ISO_DATE_RE = re.compile(
    r"^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$"
)


def infer_prop_type(value: Any) -> str:
    """Infere o tipo de uma propriedade quando não há declaração na database."""
    # Em Python bool é subclasse de int, então checamos bool antes.
    if isinstance(value, bool):
        return "checkbox"
    if isinstance(value, (int, float)):
        return "number"
    if isinstance(value, (date, datetime)):
        return "date"
    if isinstance(value, list):
        return "list"
    return "text"


def _to_iso_date(value: Any) -> str | None:
    if isinstance(value, datetime):
        return value.isoformat(timespec="seconds")
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, str):
        text = value.strip()
        if _ISO_DATE_RE.match(text):
            try:
                # Valida mês/dia reais (ex.: rejeita 2026-13-40).
                date.fromisoformat(text[:10])
            except ValueError:
                return None
            return text
    return None


def _parse_single_relation(item: Any) -> str | None:
    """Aceita string '[[Alvo]]' ou lista aninhada [['Alvo']] gerada pelo YAML."""
    if isinstance(item, str):
        match = _WIKILINK_RE.match(item.strip())
        if match:
            target = match.group(1).strip()
            return target or None
        return None
    if isinstance(item, list) and len(item) == 1:
        inner = item[0]
        if isinstance(inner, str):
            target = inner.strip().split("|", 1)[0].split("#", 1)[0].strip()
            return target or None
        if isinstance(inner, list) and len(inner) == 1 and isinstance(inner[0], str):
            target = inner[0].strip().split("|", 1)[0].split("#", 1)[0].strip()
            return target or None
    return None


def parse_relation_value(raw: Any) -> list[str] | None:
    """Extrai alvos de wikilink de uma relação nas duas formas YAML."""
    if raw is None or raw == "":
        return []
    single = _parse_single_relation(raw)
    if single is not None:
        return [single]
    if isinstance(raw, list):
        targets: list[str] = []
        for item in raw:
            parsed = _parse_single_relation(item)
            if parsed is None:
                return None
            targets.append(parsed)
        return targets
    return None


def normalize_relation_for_write(value: Any) -> str | list[str]:
    """Garante escrita de relação sempre como wikilink string (entre aspas no YAML)."""
    if isinstance(value, str):
        text = value.strip()
        if _WIKILINK_RE.match(text):
            return text
        return f"[[{text}]]"
    if isinstance(value, list):
        single = _parse_single_relation(value)
        if single is not None:
            return f"[[{single}]]"
        out: list[str] = []
        for item in value:
            if isinstance(item, str):
                text = item.strip()
                out.append(text if _WIKILINK_RE.match(text) else f"[[{text}]]")
            else:
                parsed = _parse_single_relation(item)
                out.append(f"[[{parsed}]]" if parsed is not None else str(item))
        return out
    return f"[[{value}]]"


def _is_valid_url(text: str) -> bool:
    parsed = urlparse(text.strip())
    return parsed.scheme in {"http", "https", "mailto"} and bool(
        parsed.netloc or parsed.path
    )


def _coerce_bool(raw: Any) -> tuple[bool | None, bool]:
    if isinstance(raw, bool):
        return raw, True
    if isinstance(raw, str):
        low = raw.strip().lower()
        if low in {"true", "sim", "yes", "1"}:
            return True, True
        if low in {"false", "nao", "não", "no", "0"}:
            return False, True
    return None, False


def _coerce_number(raw: Any) -> tuple[float | None, bool]:
    if isinstance(raw, bool):
        return None, False
    if isinstance(raw, (int, float)):
        return float(raw), True
    if isinstance(raw, str):
        text = raw.strip()
        if not text:
            return None, False
        try:
            return float(text), True
        except ValueError:
            return None, False
    return None, False


def _json_safe(value: Any) -> Any:
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    if isinstance(value, list):
        return [_json_safe(item) for item in value]
    if isinstance(value, dict):
        return {str(k): _json_safe(v) for k, v in value.items()}
    return value


def coerce_prop_value(
    raw: Any,
    declared_type: str | None = None,
    options: Sequence[str] | None = None,
) -> dict[str, Any]:
    """Coage um valor bruto do YAML segundo o tipo declarado (ou inferido)."""
    prop_type = declared_type or infer_prop_type(raw)

    if raw is None or raw == "":
        return {"value": None, "type": prop_type, "valid": True}

    if prop_type == "text":
        if isinstance(raw, (dict, list)):
            return {
                "value": json.dumps(_json_safe(raw), ensure_ascii=False),
                "type": "text",
                "valid": True,
            }
        return {"value": str(_json_safe(raw)), "type": "text", "valid": True}

    if prop_type == "number":
        num, ok = _coerce_number(raw)
        return {
            "value": num if ok else _json_safe(raw),
            "type": "number",
            "valid": ok,
        }

    if prop_type == "checkbox":
        flag, ok = _coerce_bool(raw)
        return {
            "value": flag if ok else _json_safe(raw),
            "type": "checkbox",
            "valid": ok,
        }

    if prop_type == "date":
        iso = _to_iso_date(raw)
        return {
            "value": iso if iso is not None else _json_safe(raw),
            "type": "date",
            "valid": iso is not None,
        }

    if prop_type == "url":
        if isinstance(raw, str) and _is_valid_url(raw):
            return {"value": raw.strip(), "type": "url", "valid": True}
        return {"value": _json_safe(raw), "type": "url", "valid": False}

    if prop_type == "select":
        if isinstance(raw, str):
            val = raw.strip()
            valid = True if not options else val in options
            return {"value": val, "type": "select", "valid": valid}
        return {"value": _json_safe(raw), "type": "select", "valid": False}

    if prop_type == "multi_select":
        if isinstance(raw, list):
            items = [str(item).strip() for item in raw if str(item).strip()]
            valid = True if not options else all(item in options for item in items)
            return {"value": items, "type": "multi_select", "valid": valid}
        if isinstance(raw, str):
            items = [raw.strip()] if raw.strip() else []
            valid = True if not options else all(item in options for item in items)
            return {"value": items, "type": "multi_select", "valid": valid}
        return {"value": _json_safe(raw), "type": "multi_select", "valid": False}

    if prop_type == "relation":
        targets = parse_relation_value(raw)
        if targets is None:
            return {"value": _json_safe(raw), "type": "relation", "valid": False}
        return {"value": targets, "type": "relation", "valid": True}

    if prop_type == "list":
        if isinstance(raw, list):
            return {"value": _json_safe(raw), "type": "list", "valid": True}
        return {"value": [_json_safe(raw)], "type": "list", "valid": True}

    return {"value": _json_safe(raw), "type": prop_type, "valid": False}


def extract_indexed_prop(raw: Any) -> dict[str, Any]:
    """Converte valor do frontmatter para as colunas tipadas da tabela props."""
    safe = _json_safe(raw)
    value_json = json.dumps(safe, ensure_ascii=False, default=str)
    value_type = infer_prop_type(raw)
    value_text: str | None = None
    value_num: float | None = None
    value_date: str | None = None

    if value_type == "checkbox":
        value_num = 1.0 if raw else 0.0
        value_text = "true" if raw else "false"
    elif value_type == "number":
        value_num = float(raw)
        value_text = str(raw)
    elif value_type == "date":
        value_date = _to_iso_date(raw)
        value_text = value_date
    elif value_type == "list":
        value_text = value_json
    elif isinstance(raw, str):
        value_text = raw
        # Se parecer data ISO ou número em texto, preenche também a coluna auxiliar
        # para acelerar filtros/ordenação tipados nas databases.
        maybe_date = _to_iso_date(raw)
        if maybe_date is not None:
            value_date = maybe_date
        else:
            maybe_num, ok = _coerce_number(raw)
            if ok:
                value_num = maybe_num
    elif raw is not None:
        value_text = value_json

    return {
        "value_json": value_json,
        "value_type": value_type,
        "value_text": value_text,
        "value_num": value_num,
        "value_date": value_date,
    }


def format_prop_for_note_detail(value_json: str | None, value_text: str | None) -> str:
    """Mantém compatibilidade com NoteDetail.props (dict[str, str])."""
    if value_json is None:
        return value_text or ""
    try:
        parsed = json.loads(value_json)
    except (TypeError, json.JSONDecodeError):
        return value_text or value_json
    if isinstance(parsed, str):
        return parsed
    return value_json
