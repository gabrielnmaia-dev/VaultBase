import hashlib
import os
import tempfile
import time
from pathlib import Path


class UnsafePathError(ValueError):
    """Caminho fora da vault, oculto ou com extensão inválida."""


class AtomicWriteError(OSError):
    """Não foi possível gravar de forma atômica após todas as tentativas.

    No Windows, os.replace falha com PermissionError quando o arquivo de
    destino está aberto por outro processo (antivírus, explorer, outro
    handle do próprio app). Tentamos novamente com backoff curto; se
    persistir, informamos claramente que o arquivo está em uso.
    """


# Número máximo de tentativas de os.replace antes de desistir. Com um
# backoff de 50 ms, 100 ms, 200 ms, 400 ms e 800 ms, o tempo total é
# inferior a ~1,6 s, aceitável para uma operação de escrita da UI.
_ATOMIC_WRITE_MAX_RETRIES = 5
# Base do backoff exponencial em segundos (primeira espera = base * 2^0).
_ATOMIC_WRITE_BACKOFF_BASE = 0.05


def _resolve_file_path(
    vault: str | Path, rel_path: str, allowed_suffix: str, label: str
) -> Path:
    vault = Path(vault).resolve()
    # Normaliza barra invertida (Windows) para barra direta, que é o
    # separador usado internamente pelo VaultBase (banco, API, grafo). No
    # Linux o Path trata "\" como parte do nome do arquivo; aqui deixamos
    # explícito para o comportamento ser consistente em qualquer SO.
    normalized = rel_path.replace("\\", "/")
    raw = Path(normalized)

    if not normalized or raw.is_absolute():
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
    cleaned = rel_folder.strip().replace("\\", "/").strip("/")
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


def rel_path_posix(vault: str | Path, file_path: str | Path) -> str:
    """Retorna o caminho relativo do arquivo em relação à vault, sempre com
    barras diretas (/), consistente em qualquer SO.

    Única fonte de verdade para caminhos relativos armazenados no índice
    (banco), na API e no grafo. No Windows, Path.resolve() pode retornar
    caminhos com barra invertida e maiúsculas diferentes devido ao
    filesystem ser case-insensitive; esta função centraliza a resolução
    para evitar divergências entre o que é gravado no índice e o que é
    consultado posteriormente.

    Nunca usa str(Path) diretamente: sempre converte via as_posix() após
    resolver contra a raiz da vault.
    """
    vault_resolved = Path(vault).resolve()
    file_resolved = Path(file_path)
    if not file_resolved.is_absolute():
        file_resolved = vault_resolved / file_resolved
    file_resolved = file_resolved.resolve()
    return file_resolved.relative_to(vault_resolved).as_posix()


def atomic_write_bytes(
    target: str | Path,
    data: bytes,
    max_retries: int = _ATOMIC_WRITE_MAX_RETRIES,
    backoff_base: float = _ATOMIC_WRITE_BACKOFF_BASE,
) -> str:
    """Grava bytes de forma atômica (arquivo temporário no mesmo dir + os.replace).

    No Windows, os.replace pode falhar com PermissionError se o arquivo de
    destino estiver aberto por outro processo. Nessa situação, tentamos
    novamente com backoff exponencial curto. Se todas as tentativas
    falharem, levanta AtomicWriteError com mensagem clara.
    """
    dest = Path(target)
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp_path: str | None = None
    last_error: OSError | None = None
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

        attempt = 0
        while True:
            try:
                os.replace(tmp_path, dest)
                tmp_path = None
                return dest.resolve().as_posix()
            except OSError as exc:
                last_error = exc
                # No Windows, arquivo em uso -> PermissionError (errno
                # EACCES). No Linux, os.replace no mesmo filesystem nunca
                # falha por arquivo em uso; este retry é um safeguard.
                if attempt >= max_retries:
                    break
                attempt += 1
                time.sleep(backoff_base * (2 ** (attempt - 1)))
    finally:
        if tmp_path is not None:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass

    if last_error is not None:
        raise AtomicWriteError(
            f"Não foi possível substituir '{dest}' após {max_retries} "
            f"tentativas (arquivo pode estar em uso por outro processo). "
            f"Último erro: {last_error}"
        ) from last_error


def atomic_write_text(target: str | Path, content: str) -> str:
    """Grava texto UTF-8 de forma atômica e retorna o caminho POSIX gravado."""
    return atomic_write_bytes(target, content.encode("utf-8"))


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
