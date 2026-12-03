from pathlib import Path


def parse_note(path: str | Path) -> dict:
    text = Path(path).read_text(encoding="utf-8")
    meta: dict[str, str] = {}
    body = text
    if text.startswith("---\n"):
        raw, _, body = text[4:].partition("\n---\n")
        for line in raw.splitlines():
            key, sep, value = line.partition(":")
            if sep:
                meta[key.strip()] = value.strip()

    tags = [t.strip() for t in meta.get("tags", "").strip("[]").split(",") if t.strip()]
    heading = next((line[2:].strip() for line in body.splitlines() if line.startswith("# ")), None)

    return {
        "title": heading or meta.get("title") or Path(path).stem,
        "tags": tags,
        "meta": meta,
        "content": body.strip(),
    }
