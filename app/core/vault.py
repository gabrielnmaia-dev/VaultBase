from pathlib import Path


class UnsafePathError(ValueError):
    """Caminho de nota fora da vault, oculto ou com extensão inválida."""


def resolve_note_path(vault: str | Path, rel_path: str) -> Path:
    """Resolve um caminho relativo à vault e garante que ele não escape dela."""
    vault = Path(vault).resolve()
    raw = Path(rel_path)

    if raw.is_absolute():
        raise UnsafePathError(f"caminho absoluto não é permitido: {rel_path}")
    if ".." in raw.parts:
        raise UnsafePathError(f"caminho com '..' não é permitido: {rel_path}")
    if any(part.startswith(".") for part in raw.parts):
        raise UnsafePathError(f"pastas/arquivos ocultos não são permitidos: {rel_path}")
    if raw.suffix.lower() != ".md":
        raise UnsafePathError(f"apenas arquivos .md são permitidos: {rel_path}")

    candidate = (vault / raw).resolve()
    try:
        candidate.relative_to(vault)
    except ValueError as exc:
        # Pega também symlink que aponta para fora da vault.
        raise UnsafePathError(f"caminho fora da vault: {rel_path}") from exc

    return candidate
