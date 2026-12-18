import logging

import pytest
from fastapi.testclient import TestClient

from app.main import create_app


@pytest.fixture
def secured_client(tmp_path):
    vault = tmp_path / "vault"
    vault.mkdir()
    (vault / "nota.md").write_text("# Nota\n", encoding="utf-8")
    app = create_app(
        vault_path=vault,
        db_path=tmp_path / "index.db",
        start_watcher=False,
        api_token="segredo-local",
    )
    with TestClient(app, base_url="http://127.0.0.1") as client:
        yield client


@pytest.mark.parametrize(
    "authorization",
    [None, "", "Bearer", "Bearer errado", "Basic segredo-local"],
)
def test_missing_or_wrong_token_returns_empty_401(secured_client, authorization):
    headers = {} if authorization is None else {"Authorization": authorization}

    for path in ["/health", "/notes", "/openapi.json"]:
        response = secured_client.get(path, headers=headers)
        assert response.status_code == 401
        assert response.content == b""
        assert b"segredo-local" not in response.content


def test_correct_token_allows_every_route(secured_client):
    headers = {"Authorization": "Bearer segredo-local"}

    health = secured_client.get("/health", headers=headers)
    notes = secured_client.get("/notes", headers=headers)

    assert health.status_code == 200
    assert health.json() == {"status": "ok"}
    assert notes.status_code == 200
    assert [note["path"] for note in notes.json()] == ["nota.md"]


def test_invalid_host_is_rejected_before_token(secured_client):
    response = secured_client.get(
        "/health",
        headers={
            "Host": "exemplo.com",
            "Authorization": "Bearer segredo-local",
        },
    )

    assert response.status_code == 400


def test_localhost_and_loopback_with_port_are_accepted(secured_client):
    headers = {"Authorization": "Bearer segredo-local"}

    assert secured_client.get("/health", headers=headers).status_code == 200
    response = secured_client.get(
        "/health",
        headers={**headers, "Host": "localhost:49152"},
    )
    assert response.status_code == 200


def test_no_token_keeps_dev_open_and_logs_warning(tmp_path, caplog, monkeypatch):
    monkeypatch.delenv("API_TOKEN", raising=False)
    vault = tmp_path / "vault"
    vault.mkdir()
    with caplog.at_level(logging.WARNING, logger="app.main"):
        app = create_app(
            vault_path=vault,
            db_path=tmp_path / "index.db",
            start_watcher=False,
        )
    with TestClient(app, base_url="http://127.0.0.1") as client:
        assert client.get("/health").status_code == 200
    assert "autenticação desligada" in caplog.text
