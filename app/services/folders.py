import os
import re
from pathlib import Path

from app.core.vault import UnsafePathError, resolve_vault_folder

_DRIVE_RE = re.compile(r"^[A-Za-z]:[\\/]")


class FolderAlreadyExists(FileExistsError):
    """Já existe pasta (ou arquivo) com esse caminho."""


def list_folders(vault: str | Path) -> list[str]:
    """Lista pastas não ocultas da vault, relativas e em ordem alfabética."""
    vault_resolved = Path(vault).resolve()
    folders: list[str] = []
    for dirpath, dirnames, _filenames in os.walk(vault_resolved, followlinks=False):
        # Poda pastas ocultas para não descer nelas (.trash, .obsidian, .git).
        dirnames[:] = sorted(d for d in dirnames if not d.startswith("."))
        current = Path(dirpath)
        for name in dirnames:
            candidate = current / name
            # Ignora symlink de pasta que escape da vault.
            try:
                candidate.resolve().relative_to(vault_resolved)
            except (OSError, RuntimeError, ValueError):
                continue
            folders.append(candidate.relative_to(vault_resolved).as_posix())
    return sorted(folders)


def create_folder(vault: str | Path, rel_folder: str) -> str:
    """Cria uma pasta dentro da vault e devolve o caminho relativo POSIX."""
    vault_resolved = Path(vault).resolve()
    # resolve_vault_folder normaliza barras nas pontas (para aceitar "/" como
    # raiz), então rejeitamos caminhos absolutos aqui antes de delegar.
    raw = rel_folder.strip()
    if raw.startswith(("/", "\\")) or Path(raw).is_absolute() or _DRIVE_RE.match(raw):
        raise UnsafePathError(f"pasta absoluta não é permitida: {rel_folder}")
    target = resolve_vault_folder(vault_resolved, rel_folder)
    if target.exists():
        raise FolderAlreadyExists(target.relative_to(vault_resolved).as_posix())
    try:
        target.mkdir(parents=True, exist_ok=False)
    except FileExistsError as exc:
        raise FolderAlreadyExists(rel_folder) from exc
    return target.relative_to(vault_resolved).as_posix()
