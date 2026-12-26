#!/usr/bin/env python3
"""Atualiza a versão única do VaultBase em todos os artefatos.

Uso:
    python scripts/bump_version.py <x.y.z>

Atualiza:
- frontend/package.json        (campo version)
- frontend/package-lock.json   (raiz e packages[""])
- frontend/src-tauri/tauri.conf.json  (campo version)
- frontend/src-tauri/Cargo.toml  (campo version da [package])
- frontend/src-tauri/Cargo.lock  (versao do pacote vaultbase)
- app/__version__.py           (__version__)
- packaging/aur/vaultbase-bin/PKGBUILD  (pkgver, se existir)

Nao aceita prefixo 'v' (a tag eh v<versao>, a versao eh x.y.z).
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent

VERSION_RE = re.compile(r"^\d+\.\d+\.\d+$")


def fail(message: str) -> None:
    print(f"ERRO: {message}", file=sys.stderr)
    sys.exit(1)


def validate_version(version: str) -> None:
    if not VERSION_RE.match(version):
        fail(
            f"Versao invalida: {version!r}. Use o formato x.y.z (sem prefixo v)."
        )


def replace_in_file(path: Path, pattern: str, repl: str, count: int = 1) -> None:
    """Substitui a primeira ocorrencia de `pattern` por `repl` em `path`."""
    text = path.read_text(encoding="utf-8")
    new_text, n = re.subn(pattern, repl, text, count=count)
    if n == 0:
        fail(f"Nenhuma ocorrencia de {pattern!r} encontrada em {path}")
    path.write_text(new_text, encoding="utf-8")
    print(f"  atualizado {path}: {pattern!r} -> {repl!r} ({n} ocorrencia(s))")


def bump_package_json(version: str) -> None:
    path = ROOT_DIR / "frontend" / "package.json"
    replace_in_file(
        path,
        r'"version":\s*"[^"]+"',
        f'"version": "{version}"',
    )


def bump_package_lock(version: str) -> None:
    path = ROOT_DIR / "frontend" / "package-lock.json"
    if not path.is_file():
        print(f"  aviso: {path} nao encontrado, pulando.")
        return
    text = path.read_text(encoding="utf-8")
    # O lockfile tem duas ocorrencias da versao do proprio projeto (topo e
    # packages[""]); as demais sao de dependencias e nao devem mudar.
    text, n_top = re.subn(
        r'(^  "name": "vaultbase-frontend",\n  "version": )"[^"]+"',
        rf'\1"{version}"',
        text,
        count=1,
        flags=re.MULTILINE,
    )
    text, n_pkg = re.subn(
        r'(\n    "": \{\n      "name": "vaultbase-frontend",\n      "version": )"[^"]+"',
        rf'\1"{version}"',
        text,
        count=1,
    )
    if n_top == 0 or n_pkg == 0:
        fail(
            f"Nao foi possivel atualizar a versao raiz em {path} "
            f"(topo={n_top}, packages[\"\"]={n_pkg})"
        )
    path.write_text(text, encoding="utf-8")
    print(f"  atualizado {path}: versao raiz -> {version}")


def bump_tauri_conf(version: str) -> None:
    path = ROOT_DIR / "frontend" / "src-tauri" / "tauri.conf.json"
    replace_in_file(
        path,
        r'"version":\s*"[^"]+"',
        f'"version": "{version}"',
    )


def bump_cargo_toml(version: str) -> None:
    path = ROOT_DIR / "frontend" / "src-tauri" / "Cargo.toml"
    # Somente a versao da [package], nao de dependencias.
    text = path.read_text(encoding="utf-8")
    new_text, n = re.subn(
        r'^version = "[^"]+"',
        f'version = "{version}"',
        text,
        count=1,
        flags=re.MULTILINE,
    )
    if n == 0:
        fail(f"Nenhuma ocorrencia de 'version = ...' encontrada em {path}")
    path.write_text(new_text, encoding="utf-8")
    print(f"  atualizado {path}: version = ... -> {version} ({n} ocorrencia(s))")


def bump_cargo_lock(version: str) -> None:
    path = ROOT_DIR / "frontend" / "src-tauri" / "Cargo.lock"
    if not path.is_file():
        print(f"  aviso: {path} nao encontrado, pulando.")
        return
    # O Cargo.lock tem uma secao [[package]] com name = "vaultbase" e
    # version = "x.y.z". Substituimos somente a versao desse pacote.
    text = path.read_text(encoding="utf-8")
    # Encontra o bloco [[package]] com name = "vaultbase" e troca a version
    # dentro desse bloco (ate o proximo [[package]] ou fim do arquivo).
    pattern = re.compile(
        r"(\[\[package\]\]\nname = \"vaultbase\"\nversion = \")[^\"]+(\")",
    )
    new_text, n = pattern.subn(lambda m: m.group(1) + version + m.group(2), text, count=1)
    if n == 0:
        fail(f"Nenhuma versao do pacote vaultbase encontrada em {path}")
    path.write_text(new_text, encoding="utf-8")
    print(f"  atualizado {path}: versao do vaultbase -> {version} ({n} ocorrencia(s))")


def bump_app_version(version: str) -> None:
    path = ROOT_DIR / "app" / "__version__.py"
    text = path.read_text(encoding="utf-8")
    new_text, n = re.subn(
        r'^__version__ = "[^"]+"',
        f'__version__ = "{version}"',
        text,
        count=1,
        flags=re.MULTILINE,
    )
    if n == 0:
        fail(f"Nenhuma ocorrencia de '__version__ = ...' encontrada em {path}")
    path.write_text(new_text, encoding="utf-8")
    print(f"  atualizado {path}: __version__ = ... -> {version} ({n} ocorrencia(s))")


def bump_pkgbuild(version: str) -> None:
    path = ROOT_DIR / "packaging" / "aur" / "vaultbase-bin" / "PKGBUILD"
    if not path.is_file():
        print(f"  aviso: {path} nao encontrado, pulando.")
        return
    text = path.read_text(encoding="utf-8")
    new_text, n = re.subn(
        r'^pkgver=.*$',
        f'pkgver={version}',
        text,
        count=1,
        flags=re.MULTILINE,
    )
    if n == 0:
        fail(f"Nenhuma ocorrencia de 'pkgver=...' encontrada em {path}")
    path.write_text(new_text, encoding="utf-8")
    print(f"  atualizado {path}: pkgver= ... -> {version} ({n} ocorrencia(s))")


def main() -> None:
    if len(sys.argv) != 2:
        fail("Uso: python scripts/bump_version.py <x.y.z>")

    version = sys.argv[1]
    validate_version(version)

    print(f"Bumpando versao para {version} ...")
    bump_package_json(version)
    bump_package_lock(version)
    bump_tauri_conf(version)
    bump_cargo_toml(version)
    bump_cargo_lock(version)
    bump_app_version(version)
    bump_pkgbuild(version)
    print(f"Versao {version} aplicada em todos os artefatos.")


if __name__ == "__main__":
    main()
