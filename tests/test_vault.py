import os
import pytest
from unittest.mock import patch

from app.core.vault import (
    AtomicWriteError,
    UnsafePathError,
    atomic_write_bytes,
    atomic_write_text,
    compute_version,
    matches_etag,
    resolve_note_path,
    resolve_vault_folder,
    resolve_vbase_path,
)


@pytest.fixture
def vault(tmp_path):
    root = tmp_path / "vault"
    (root / "sub").mkdir(parents=True)
    (root / "nota.md").write_text("# Nota\n", encoding="utf-8")
    (root / "sub" / "aninhada.md").write_text("# Aninhada\n", encoding="utf-8")
    return root


def test_resolves_valid_relative_path(vault):
    resolved = resolve_note_path(vault, "sub/aninhada.md")

    assert resolved == (vault / "sub" / "aninhada.md").resolve()
    assert resolved.is_file()


def test_resolves_backslash_path_windows_style(vault):
    # Barra invertida (estilo Windows) é normalizada para barra direta
    # antes da resolução, mantendo o comportamento consistente em qualquer SO.
    resolved = resolve_note_path(vault, "sub\\aninhada.md")

    assert resolved == (vault / "sub" / "aninhada.md").resolve()
    assert resolved.is_file()


def test_resolves_backslash_path_rejects_traversal(vault):
    # Traversal com barra invertida também é rejeitado.
    with pytest.raises(UnsafePathError):
        resolve_note_path(vault, "sub\\..\\..\\fora.md")


@pytest.mark.parametrize(
    "unsafe",
    [
        "../fora.md",
        "sub/../../fora.md",
        "..",
        "",
    ],
)
def test_rejects_traversal(vault, unsafe):
    with pytest.raises(UnsafePathError):
        resolve_note_path(vault, unsafe)


def test_rejects_absolute_path(vault):
    with pytest.raises(UnsafePathError):
        resolve_note_path(vault, str(vault / "nota.md"))


@pytest.mark.parametrize(
    "unsafe",
    [
        "nota.txt",
        "nota",
        ".trash/velha.md",
        ".obsidian/config.md",
        "sub/.oculta/nota.md",
        ".nota.md",
    ],
)
def test_rejects_non_md_and_hidden_paths(vault, unsafe):
    with pytest.raises(UnsafePathError):
        resolve_note_path(vault, unsafe)


def test_rejects_symlink_pointing_outside(vault, tmp_path):
    outside = tmp_path / "fora.md"
    outside.write_text("# Fora\n", encoding="utf-8")
    (vault / "link.md").symlink_to(outside)

    with pytest.raises(UnsafePathError):
        resolve_note_path(vault, "link.md")


def test_allows_symlink_pointing_inside(vault):
    (vault / "link.md").symlink_to(vault / "nota.md")

    assert resolve_note_path(vault, "link.md") == (vault / "nota.md").resolve()


def test_resolve_vbase_path_valid_and_invalid(vault, tmp_path):
    (vault / "Bases").mkdir()
    (vault / "Bases" / "Projetos.vbase").write_text("source: {}\n", encoding="utf-8")

    assert (
        resolve_vbase_path(vault, "Bases/Projetos.vbase")
        == (vault / "Bases" / "Projetos.vbase").resolve()
    )
    assert (
        resolve_vbase_path(vault, "Novo.vbase") == (vault / "Novo.vbase").resolve()
    )

    for unsafe in [
        "../fora.vbase",
        "nota.md",
        ".oculta/base.vbase",
        ".base.vbase",
        "",
        str(vault / "Projetos.vbase"),
    ]:
        with pytest.raises(UnsafePathError):
            resolve_vbase_path(vault, unsafe)

    outside = tmp_path / "fora.vbase"
    outside.write_text("source: {}\n", encoding="utf-8")
    (vault / "link.vbase").symlink_to(outside)
    with pytest.raises(UnsafePathError):
        resolve_vbase_path(vault, "link.vbase")


def test_resolve_vault_folder(vault, tmp_path):
    assert resolve_vault_folder(vault, "") == vault.resolve()
    assert resolve_vault_folder(vault, "/") == vault.resolve()
    assert resolve_vault_folder(vault, "sub/") == (vault / "sub").resolve()
    assert resolve_vault_folder(vault, "Projetos/2026") == (
        vault / "Projetos" / "2026"
    ).resolve()

    for unsafe in ["../fora", "sub/../../fora", ".trash", "sub/.oculta"]:
        with pytest.raises(UnsafePathError):
            resolve_vault_folder(vault, unsafe)

    outside = tmp_path / "fora_dir"
    outside.mkdir()
    (vault / "ext").symlink_to(outside)
    with pytest.raises(UnsafePathError):
        resolve_vault_folder(vault, "ext")


def test_atomic_write_text_creates_and_replaces_without_leftovers(vault):
    target = vault / "sub" / "nova.md"
    atomic_write_text(target, "olá\n")
    assert target.read_text(encoding="utf-8") == "olá\n"

    atomic_write_text(target, "atualizada\n")
    assert target.read_text(encoding="utf-8") == "atualizada\n"
    assert [p.name for p in target.parent.iterdir() if p.name.startswith(".tmp")] == []


def _permission_error():
    exc = PermissionError(13, "Permission denied")
    exc.errno = 13  # EACCES no Windows
    return exc


def test_atomic_write_retries_then_succeeds(vault):
    # os.replace falha nas duas primeiras tentativas (arquivo em uso) e
    # sucesso na terceira; o conteúdo final deve estar correto.
    target = vault / "sub" / "nova.md"
    real_replace = os.replace  # captura o replace real antes do patch
    calls = {"n": 0}

    def fake_replace(src, dst):
        calls["n"] += 1
        if calls["n"] < 3:
            raise _permission_error()
        # Na terceira chamada, faz o replace de verdade (função real).
        real_replace(src, dst)

    with patch("app.core.vault.os.replace", side_effect=fake_replace):
        with patch("app.core.vault.time.sleep"):  # acelera o teste
            atomic_write_bytes(target, b"conteudo final\n")

    assert target.read_text(encoding="utf-8") == "conteudo final\n"
    assert calls["n"] == 3
    assert [p.name for p in target.parent.iterdir() if p.name.startswith(".tmp")] == []


def test_atomic_write_fails_persistently_raises_clear_error(vault):
    # os.replace falha sempre; depois de max_retries levanta AtomicWriteError
    # com mensagem clara e limpa o temporário.
    target = vault / "sub" / "nova.md"

    with patch("app.core.vault.os.replace", side_effect=_permission_error()):
        with patch("app.core.vault.time.sleep"):  # acelera o teste
            with pytest.raises(AtomicWriteError) as excinfo:
                atomic_write_bytes(target, b"nunca gravado", max_retries=2)

    assert isinstance(excinfo.value, AtomicWriteError)
    assert "tentativas" in str(excinfo.value)
    assert not target.exists()  # arquivo de destino nunca foi criado
    assert [p.name for p in target.parent.iterdir() if p.name.startswith(".tmp")] == []


def test_compute_version_and_matches_etag():
    v1 = compute_version(b"conteudo A")
    v2 = compute_version(b"conteudo B")
    assert len(v1) == 16
    assert v1 != v2
    assert matches_etag(v1, v1)
    assert matches_etag(f'"{v1}"', v1)
    assert matches_etag(f'W/"{v1}"', v1)
    assert not matches_etag(f'"{v2}"', v1)
    assert not matches_etag(None, v1)
    assert not matches_etag("", v1)
