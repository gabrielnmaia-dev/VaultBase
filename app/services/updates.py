"""Verificação de atualizações do VaultBase via GitHub.

Consulta https://api.github.com/repos/<owner>/<repo>/releases/latest
e compara com a versão atual do app. Não há auto-update; apenas informa
se há uma nova versão estável disponível.
"""

from __future__ import annotations

import urllib.request
import urllib.error
import json
from typing import Any


GITHUB_API_LATEST = (
    "https://api.github.com/repos/gabrielnmaia-dev/VaultBase/releases/latest"
)

REQUEST_TIMEOUT = 5  # segundos


def check_github_update(current_version: str) -> dict[str, Any] | None:
    """Retorna informações da nova versão se disponível, senão None.

    Não levanta exceções: falhas de rede/timeout viram None para não
    derrubar a UI nem o backend.
    """
    try:
        req = urllib.request.Request(
            GITHUB_API_LATEST,
            headers={"Accept": "application/vnd.github+json", "User-Agent": "VaultBase"},
        )
        with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT) as resp:
            if resp.status != 200:
                return None
            data = json.loads(resp.read().decode("utf-8"))
    except Exception:
        return None

    tag = data.get("tag_name", "")
    if not tag:
        return None
    latest = tag.lstrip("v")
    if latest == current_version:
        return None
    if data.get("prerelease"):
        return None

    return {
        "current": current_version,
        "latest": latest,
        "url": data.get("html_url", ""),
        "name": data.get("name") or latest,
        "body": (data.get("body") or "").split("\n")[0],
    }
