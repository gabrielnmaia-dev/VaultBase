import hashlib
import os
import tempfile
from pathlib import Path


class UnsafePathError(ValueError):
    """Caminho fora da vault, oculto ou com extensão inválida."""


def _resolve_file_path(
    vault: str | Path, rel_path: str, allowed_suffix: str, label: str
) -> Path:
    vault = Path(vault).resolve()
    raw = Path(rel_path)

    if not rel_path or raw.is_absolute():
        raise UnsafePathError(f"caminho absoluto ou vazio não é permitido: {rel_path}")
    if ".." in raw.parts:
        raise UnsafePathError(f"caminho com '..' não é permitido: {rel_path}")
    if any(part.startswith(".") for part in raw.parts):
        raise UnsafePathError(
            f"pastas/arquivos ocultos não são permitidos: {rel_path}"
        )
    if raw.suffix.lower() != allowed_suffix:
        raise UnsafePathError(f"apenas arquivos {label} são permitidos: {rel_path}")

    candidate = (vault / raw).resolve()
    try:
        candidate.relative_to(vault)
    except ValueError as exc:
        # Pega também symlink que aponta para fora da vault.
        raise UnsafePathError(f"caminho fora da vault: {rel_path}") from exc

    return candidate


def resolve_note_path(vault: str | Path, rel_path: str) -> Path:
    """Resolve um caminho relativo de nota (.md) e garante que não escape da vault."""
    return _resolve_file_path(vault, rel_path, ".md", ".md")


def resolve_vbase_path(vault: str | Path, rel_path: str) -> Path:
    """Resolve um caminho relativo de database (.vbase) dentro da vault."""
    return _resolve_file_path(vault, rel_path, ".vbase", ".vbase")


def resolve_vault_folder(vault: str | Path, rel_folder: str) -> Path:
    """Resolve uma pasta relativa à vault, rejeitando traversal e pastas ocultas."""
    vault = Path(vault).resolve()
    cleaned = rel_folder.strip().strip("/")
    if not cleaned:
        return vault

    raw = Path(cleaned)
    if raw.is_absolute():
        raise UnsafePathError(f"pasta absoluta não é permitida: {rel_folder}")
    if ".." in raw.parts:
        raise UnsafePathError(f"pasta com '..' não é permitida: {rel_folder}")
    if any(part.startswith(".") for part in raw.parts):
        raise UnsafePathError(f"pasta oculta não é permitida: {rel_folder}")

    candidate = (vault / raw).resolve()
    try:
        candidate.relative_to(vault)
    except ValueError as exc:
        raise UnsafePathError(f"pasta fora da vault: {rel_folder}") from exc
    return candidate


def atomic_write_bytes(target: str | Path, data: bytes) -> None:
    """Grava bytes de forma atômica (arquivo temporário no mesmo dir + os.replace)."""
    dest = Path(target)
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp_path: str | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="wb",
            dir=dest.parent,
            prefix=".tmp-",
            delete=False,
        ) as tmp:
            tmp_path = tmp.name
            tmp.write(data)
            tmp.flush()
            os.fsync(tmp.fileno())
        os.replace(tmp_path, dest)
        tmp_path = None
    finally:
        if tmp_path is not None:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass


def atomic_write_text(target: str | Path, content: str) -> None:
    """Grava texto UTF-8 de forma atômica."""
    atomic_write_bytes(target, content.encode("utf-8"))


def compute_version(raw_bytes: bytes) -> str:
    """Hash SHA-256 curto dos bytes do arquivo para concorrência otimista."""
    return hashlib.sha256(raw_bytes).hexdigest()[:16]


def matches_etag(if_match: str | None, current_version: str) -> bool:
    """Compara o cabeçalho If-Match com a versão atual (aceita aspas e W/)."""
    if not if_match:
        return False
    token = if_match.strip()
    if token.startswith("W/"):
        token = token[2:].strip()
    if len(token) >= 2 and token[0] == '"' and token[-1] == '"':
        token = token[1:-1]
    return token == current_version
