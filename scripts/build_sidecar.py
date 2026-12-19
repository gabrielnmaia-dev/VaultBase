#!/usr/bin/env python3
"""Gera o binário do sidecar backend (PyInstaller) para a plataforma atual.

Não faz cross-compile: gere o sidecar Linux no Linux, Windows no Windows e
macOS no macOS. O resultado é gravado em
frontend/src-tauri/binaries/vaultbase-backend-<target-triple>[.exe].

Substitui scripts/build_sidecar.sh, que agora é um wrapper fino que chama
este arquivo.
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
OUTPUT_DIR = ROOT_DIR / "frontend" / "src-tauri" / "binaries"
BUILD_DIR = ROOT_DIR / ".build" / "sidecar"


def default_python() -> Path:
    """Escolhe o Python do projeto: .venv local se existir, senao o atual."""
    candidates = [
        ROOT_DIR / ".venv" / "bin" / "python",
        ROOT_DIR / ".venv" / "Scripts" / "python.exe",
    ]
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    return Path(sys.executable)

# Hidden imports comuns do uvicorn (loops, protocolos, lifespan, logging).
UVICORN_HIDDEN_IMPORTS = [
    "uvicorn.logging",
    "uvicorn.loops.auto",
    "uvicorn.loops.asyncio",
    "uvicorn.loops.uvloop",
    "uvicorn.protocols.http.auto",
    "uvicorn.protocols.http.h11_impl",
    "uvicorn.protocols.http.httptools_impl",
    "uvicorn.protocols.websockets.auto",
    "uvicorn.protocols.websockets.websockets_impl",
    "uvicorn.lifespan.on",
    "uvicorn.lifespan.off",
]

# Hidden imports do watchdog por plataforma.
WATCHDOG_HIDDEN_IMPORTS = {
    "Linux": [
        "watchdog.observers.inotify",
        "watchdog.observers.inotify_buffer",
    ],
    "Darwin": [
        "watchdog.observers.fsevents",
    ],
    "Windows": [
        "watchdog.observers.read_directory_changes",
        "watchdog.observers.api",
    ],
}


def fail(message: str) -> None:
    """Imprime erro em stderr e encerra com código 1."""
    print(f"ERRO: {message}", file=sys.stderr)
    sys.exit(1)


def discover_target_triple() -> str:
    """Descobre o target triple com `rustc -vV` (linha `host:`)."""
    try:
        result = subprocess.run(
            ["rustc", "-vV"],
            check=True,
            capture_output=True,
            text=True,
        )
    except FileNotFoundError:
        fail("rustc não encontrado. Instale o Rust antes de gerar o sidecar.")
    except subprocess.CalledProcessError as exc:
        fail(f"rustc -vV falhou (código {exc.returncode}): {exc.stderr.strip()}")

    for line in result.stdout.splitlines():
        if line.startswith("host:"):
            triple = line.split(":", 1)[1].strip()
            if triple:
                return triple
    fail("Não foi possível descobrir o target triple com `rustc -vV`.")


def require_python(python: Path) -> None:
    """Valida que o Python existe e consegue importar módulos do projeto."""
    if not python.is_file():
        fail(
            f"Python não encontrado em {python}. "
            "Crie .venv e instale requirements-dev.txt."
        )
    try:
        subprocess.run(
            [str(python), "-c", "import app.core.vault; print('ok')"],
            check=True,
            capture_output=True,
            text=True,
            cwd=str(ROOT_DIR),
        )
    except subprocess.CalledProcessError as exc:
        fail(
            f"Python em {python} não consegue importar o pacote app. "
            f"Instale requirements-dev.txt. Detalhe: {exc.stderr.strip()}"
        )


def require_pyinstaller(python: Path) -> None:
    """Valida que o PyInstaller está instalado no Python informado."""
    try:
        subprocess.run(
            [str(python), "-c", "import PyInstaller"],
            check=True,
            capture_output=True,
            text=True,
        )
    except subprocess.CalledProcessError:
        fail(
            f"PyInstaller ausente no {python}. "
            f"Rode: {python} -m pip install -r requirements-dev.txt"
        )


def watchdog_hidden_imports() -> list[str]:
    """Retorna os hidden imports do watchdog para o SO atual."""
    platform = os.name if os.name == "nt" else __import__("platform").system()
    if platform == "Windows":
        return list(WATCHDOG_HIDDEN_IMPORTS["Windows"])
    return list(WATCHDOG_HIDDEN_IMPORTS.get(platform, []))


def build_sidecar(python: Path, target_triple: str) -> Path:
    """Roda o PyInstaller e retorna o caminho do binário gerado."""
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    BUILD_DIR.mkdir(parents=True, exist_ok=True)

    executable_name = "vaultbase-backend"
    if platform_is_windows():
        executable_name += ".exe"

    cmd = [
        str(python), "-m", "PyInstaller",
        "--noconfirm",
        "--clean",
        "--onefile",
        "--name", "vaultbase-backend",
        "--paths", str(ROOT_DIR),
        "--distpath", str(BUILD_DIR / "dist"),
        "--workpath", str(BUILD_DIR / "work"),
        "--specpath", str(BUILD_DIR),
    ]

    for hidden in UVICORN_HIDDEN_IMPORTS:
        cmd.extend(["--hidden-import", hidden])
    for hidden in watchdog_hidden_imports():
        cmd.extend(["--hidden-import", hidden])

    cmd.append(str(ROOT_DIR / "app" / "sidecar.py"))

    print(f"Rodando PyInstaller (target: {target_triple})...")
    try:
        subprocess.run(cmd, check=True, cwd=str(ROOT_DIR))
    except subprocess.CalledProcessError as exc:
        fail(f"PyInstaller falhou (código {exc.returncode}). Veja os logs acima.")

    produced = BUILD_DIR / "dist" / "vaultbase-backend"
    if platform_is_windows():
        produced = BUILD_DIR / "dist" / "vaultbase-backend.exe"

    if not produced.is_file():
        fail(
            f"PyInstaller terminou mas não produziu {produced}. "
            "Verifique o spec e os hidden imports."
        )

    output = OUTPUT_DIR / f"vaultbase-backend-{target_triple}"
    if platform_is_windows():
        output = OUTPUT_DIR / f"vaultbase-backend-{target_triple}.exe"

    shutil.copyfile(produced, output)
    output.chmod(0o755)
    print(f"Sidecar criado: {output}")
    return output


def platform_is_windows() -> bool:
    import platform as _platform

    return _platform.system() == "Windows"


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Gera o sidecar backend empacotado com PyInstaller."
    )
    parser.add_argument(
        "--python",
        default=None,
        help=(
            "Caminho do interpretador Python "
            "(padrão: .venv local, se existir; senão o Python atual)."
        ),
    )
    args = parser.parse_args()

    python = Path(args.python) if args.python else default_python()

    require_python(python)
    require_pyinstaller(python)
    target_triple = discover_target_triple()
    build_sidecar(python, target_triple)


if __name__ == "__main__":
    main()
