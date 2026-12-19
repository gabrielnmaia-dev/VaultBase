"""Testes de regressao para falhas especificas do Windows.

Estes testes documentam comportamentos que diferem no Windows e devem
passar em ambos os SOs apos a correcao da causa raiz. NAO usar skip/xfail
para mascarar a falha.
"""

import time
from pathlib import PureWindowsPath

import pytest

from app.core.vault import atomic_write_text, compute_version, resolve_note_path


# ---------------------------------------------------------------------------
# (a) Normalizacao com PureWindowsPath: caminho com barra invertida deve
#     ser resolvido de forma consistente com o indice (que usa as_posix).
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("rel_path", ["sub/nota.md", "sub\\nota.md"])
def test_resolve_note_path_consistent_across_separators(tmp_path, rel_path):
    """Caminho com barra invertida (estilo Windows) resolve para o mesmo
    caminho POSIX que o equivalente com barra direta."""
    vault = tmp_path / "vault"
    vault.mkdir()
    (vault / "sub").mkdir()
    (vault / "sub" / "nota.md").write_text("# x\n", encoding="utf-8")

    resolved = resolve_note_path(vault, rel_path)
    expected = (vault / "sub" / "nota.md").resolve()
    assert resolved == expected

    rel = resolved.relative_to(vault.resolve()).as_posix()
    assert "\\" not in rel
    assert rel == "sub/nota.md"


def test_resolve_note_path_case_insensitive_consistency(tmp_path):
    """No Windows o filesystem e case-insensitive; a resolucao nao deve
    produzir caminhos que diferem apenas por maiusculas do gravado no
    indice."""
    vault = tmp_path / "vault"
    vault.mkdir()
    (vault / "Projetos").mkdir()
    (vault / "Projetos" / "Nota.md").write_text("# x\n", encoding="utf-8")

    win_rel = str(PureWindowsPath("Projetos") / "Nota.md")
    resolved = resolve_note_path(vault, win_rel)
    rel = resolved.relative_to(vault.resolve()).as_posix()

    created_rel = (
        (vault / "Projetos" / "Nota.md").resolve().relative_to(vault.resolve()).as_posix()
    )
    assert rel == created_rel


# ---------------------------------------------------------------------------
# (b) Granularidade do mtime no Windows: duas escritas seguidas em
#     poucos milissegundos podem nao alterar o mtime (resolucao ~1s em
#     alguns sistemas de arquivos do Windows), fazendo o indice nao
#     detectar a mudança se dependesse apenas de mtime.
# ---------------------------------------------------------------------------
def test_atomic_write_twice_fast_changes_content_and_version(tmp_path):
    """Duas escritas atomicas seguidas em poucos milissegundos devem
    produzir conteudo e versao diferentes no disco."""
    target = tmp_path / "nota.md"
    atomic_write_text(target, "versao 1\n")
    h1 = compute_version(target.read_bytes())

    time.sleep(0.01)
    atomic_write_text(target, "versao 2\n")
    h2 = compute_version(target.read_bytes())

    assert target.read_text(encoding="utf-8") == "versao 2\n"
    assert h1 != h2, "duas escritas devem produzir versoes diferentes"


def test_atomic_write_then_reindex_detects_change(tmp_path):
    """Após atomic_write_text, uma nova leitura dos bytes deve refletir
    o conteudo gravado, mesmo sem pausa entre escritas."""
    target = tmp_path / "nota.md"
    atomic_write_text(target, "conteudo A\n")
    v_a = compute_version(target.read_bytes())

    atomic_write_text(target, "conteudo B\n")
    v_b = compute_version(target.read_bytes())

    assert v_a != v_b
    assert target.read_text(encoding="utf-8") == "conteudo B\n"
