#!/usr/bin/env python3
"""Verifica que a versao e unica e consistente em todos os artefatos.

Uso:
    python scripts/check_versions.py [tag_com_v_prefixo]

Se um argumento for fornecido (ex.: v0.1.0), tambem verifica que a versao
bate com a tag. No GitHub Actions, pode-se passar ${GITHUB_REF_NAME}.

Falha com codigo de saida != 0 se as versoes divergirem entre si ou da tag.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent

VERSION_RE = re.compile(r"^(\d+)\.(\d+)\.(\d+)$")


def fail(message: str) -> None:
    print(f"ERRO: {message}", file=sys.stderr)
    sys.exit(1)


def read_package_json() -> str:
    path = ROOT_DIR / "frontend" / "package.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    return data["version"]


def read_package_lock() -> str | None:
    path = ROOT_DIR / "frontend" / "package-lock.json"
    if not path.is_file():
        return None
    data = json.loads(path.read_text(encoding="utf-8"))
    root_version = data.get("version")
    package_version = data.get("packages", {}).get("", {}).get("version")
    if not root_version or not package_version:
        fail(f"nao foi possivel ler versao raiz em {path}")
    if root_version != package_version:
        fail(
            f"versoes divergentes dentro de {path}: "
            f"raiz={root_version}, packages['']={package_version}"
        )
    return root_version


def read_tauri_conf() -> str:
    path = ROOT_DIR / "frontend" / "src-tauri" / "tauri.conf.json"
    text = path.read_text(encoding="utf-8")
    m = re.search(r'"version":\s*"([^"]+)"', text)
    if not m:
        fail(f"nao foi possivel ler versao em {path}")
    return m.group(1)


def read_cargo_toml() -> str:
    path = ROOT_DIR / "frontend" / "src-tauri" / "Cargo.toml"
    text = path.read_text(encoding="utf-8")
    m = re.search(r'^version = "([^"]+)"', text, re.MULTILINE)
    if not m:
        fail(f"nao foi possivel ler versao em {path}")
    return m.group(1)


def read_cargo_lock() -> str:
    path = ROOT_DIR / "frontend" / "src-tauri" / "Cargo.lock"
    if not path.is_file():
        return None
    text = path.read_text(encoding="utf-8")
    # Encontra o bloco [[package]] com name = "vaultbase" e pega a versao.
    m = re.search(
        r"\[\[package\]\]\nname = \"vaultbase\"\nversion = \"([^\"]+)\"",
        text,
    )
    if not m:
        fail(f"nao foi possivel ler versao do vaultbase em {path}")
    return m.group(1)


def read_app_version() -> str:
    path = ROOT_DIR / "app" / "__version__.py"
    text = path.read_text(encoding="utf-8")
    m = re.search(r'^__version__ = "([^"]+)"', text, re.MULTILINE)
    if not m:
        fail(f"nao foi possivel ler versao em {path}")
    return m.group(1)


def read_pkgbuild() -> str | None:
    path = ROOT_DIR / "packaging" / "aur" / "vaultbase-bin" / "PKGBUILD"
    if not path.is_file():
        return None
    text = path.read_text(encoding="utf-8")
    m = re.search(r'^pkgver=([^\n]+)', text, re.MULTILINE)
    if not m:
        fail(f"nao foi possivel ler pkgver em {path}")
    # Remove comentario inline (ex.: "0.1.0  # atualizado por ...").
    return m.group(1).split("#", 1)[0].strip()


def parse_version(version: str, fonte: str) -> tuple[int, int, int]:
    m = VERSION_RE.match(version)
    if not m:
        fail(f"versao invalida em {fonte}: {version!r} (esperado x.y.z)")
    return tuple(int(g) for g in m.groups())


def main() -> None:
    tag_arg = sys.argv[1] if len(sys.argv) > 1 else None

    fontes = {
        "frontend/package.json": read_package_json(),
        "frontend/src-tauri/tauri.conf.json": read_tauri_conf(),
        "frontend/src-tauri/Cargo.toml": read_cargo_toml(),
        "app/__version__.py": read_app_version(),
    }

    package_lock_ver = read_package_lock()
    if package_lock_ver is not None:
        fontes["frontend/package-lock.json"] = package_lock_ver

    cargo_lock_ver = read_cargo_lock()
    if cargo_lock_ver is not None:
        fontes["frontend/src-tauri/Cargo.lock"] = cargo_lock_ver

    pkgbuild_ver = read_pkgbuild()
    if pkgbuild_ver is not None:
        fontes["packaging/aur/vaultbase-bin/PKGBUILD"] = pkgbuild_ver

    print("Versoes encontradas:")
    for fonte, ver in fontes.items():
        print(f"  {fonte}: {ver}")

    versoes = set(fontes.values())
    if len(versoes) != 1:
        fail(f"Versoes divergentes entre artefatos: {versoes}")

    versao = next(iter(versoes))
    parse_version(versao, "todos os artefatos")

    if tag_arg is not None:
        tag = tag_arg
        if tag.startswith("refs/tags/"):
            tag = tag[len("refs/tags/"):]
        if tag.startswith("v"):
            tag_versao = tag[1:]
        else:
            tag_versao = tag
        if tag_versao != versao:
            fail(
                f"Versao dos artefatos ({versao}) nao bate com a tag ({tag_arg})"
            )
        print(f"Tag {tag_arg} confere com a versao {versao}.")

    print(f"Todas as versoes estao consistentes: {versao}")


if __name__ == "__main__":
    main()
