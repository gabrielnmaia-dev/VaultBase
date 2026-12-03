import pytest

from app.core.vault import UnsafePathError, resolve_note_path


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
