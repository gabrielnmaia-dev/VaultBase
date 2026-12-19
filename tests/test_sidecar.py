import os
import signal
import socket
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path

import httpx
import pytest

PROJECT_ROOT = Path(__file__).resolve().parents[1]
TOKEN = "token-do-teste"

# No Windows, sinais (SIGTERM/SIGINT) e o monitor por PARENT_PID
# (os.kill(pid, 0)) não se comportam como no Unix. Esses testes de
# encerramento de processo são específicos de Unix e rodam no CI Linux.
requires_unix = pytest.mark.skipif(
    sys.platform == "win32",
    reason="Sinais e monitor de pai sao específicos do Unix; travar no Windows.",
)


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


@requires_unix
def test_sidecar_exits_when_parent_disappears(tmp_path):
    # Simula a morte do processo Tauri sem usar um SIGTERM contra o sidecar:
    # o wrapper vive pouco e o monitor por PARENT_PID deve pedir shutdown.
    vault = tmp_path / "vault"
    vault.mkdir()
    (vault / "nota.md").write_text("# Nota\n", encoding="utf-8")
    port = free_port()
    parent = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(2)"])
    log_path = tmp_path / "sidecar.log"
    env = {
        **os.environ,
        "VAULT_PATH": str(vault),
        "DB_PATH": str(tmp_path / "index.db"),
        "PORT": str(port),
        "API_TOKEN": TOKEN,
        "PARENT_PID": str(parent.pid),
    }
    with log_path.open("w") as log_file:
        process = subprocess.Popen(
            [sys.executable, "-m", "app.sidecar"],
            cwd=PROJECT_ROOT,
            env=env,
            stdout=log_file,
            stderr=subprocess.STDOUT,
        )
        try:
            wait_for_health(port, process)
            parent.wait(timeout=5)
            return_code = process.wait(timeout=10)
            assert return_code in {0, -15}
            assert process.poll() is not None
            assert "Processo pai" in log_path.read_text(encoding="utf-8")
        finally:
            if parent.poll() is None:
                parent.kill()
                parent.wait(timeout=5)
            if process.poll() is None:
                process.kill()
                process.wait(timeout=5)


def wait_for_health(port: int, process: subprocess.Popen) -> None:
    deadline = time.monotonic() + 15
    last_error = None
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise AssertionError(f"sidecar saiu antes do health: {process.returncode}")
        try:
            response = httpx.get(
                f"http://127.0.0.1:{port}/health",
                headers={"Authorization": f"Bearer {TOKEN}"},
                timeout=0.5,
            )
            if response.status_code == 200:
                return
        except httpx.HTTPError as exc:
            last_error = exc
        time.sleep(0.05)
    raise AssertionError(f"sidecar não respondeu /health: {last_error}")


@contextmanager
def running_sidecar(tmp_path: Path):
    vault = tmp_path / "vault"
    vault.mkdir()
    (vault / "nota.md").write_text("# Nota\n", encoding="utf-8")
    port = free_port()
    log_path = tmp_path / "sidecar.log"
    env = {
        **os.environ,
        "VAULT_PATH": str(vault),
        "DB_PATH": str(tmp_path / "indexes" / "test.db"),
        "PORT": str(port),
        "API_TOKEN": TOKEN,
        # Garante o Observer nativo mesmo se o shell de dev tiver outro valor.
        "WATCHER_POLLING": "0",
    }
    with log_path.open("w") as log_file:
        process = subprocess.Popen(
            [sys.executable, "-m", "app.sidecar"],
            cwd=PROJECT_ROOT,
            env=env,
            stdout=log_file,
            stderr=subprocess.STDOUT,
        )
        try:
            wait_for_health(port, process)
            yield process, port
        except Exception:
            if process.poll() is None:
                process.kill()
                process.wait(timeout=5)
            raise
        finally:
            if process.poll() is None:
                process.kill()
                process.wait(timeout=5)


def test_sidecar_enforces_token_and_host(tmp_path):
    with running_sidecar(tmp_path) as (_process, port):
        base_url = f"http://127.0.0.1:{port}"

        assert httpx.get(f"{base_url}/health").status_code == 401
        wrong = httpx.get(
            f"{base_url}/health", headers={"Authorization": "Bearer errado"}
        )
        assert wrong.status_code == 401
        assert wrong.content == b""

        headers = {"Authorization": f"Bearer {TOKEN}"}
        assert httpx.get(f"{base_url}/health", headers=headers).json() == {
            "status": "ok"
        }
        notes = httpx.get(f"{base_url}/notes", headers=headers)
        assert notes.status_code == 200
        assert [note["path"] for note in notes.json()] == ["nota.md"]

        invalid_host = httpx.get(
            f"{base_url}/health",
            headers={**headers, "Host": "exemplo.com"},
        )
        assert invalid_host.status_code == 400


@requires_unix
@pytest.mark.parametrize("shutdown_signal", [signal.SIGTERM, signal.SIGINT])
def test_sidecar_shuts_down_cleanly(tmp_path, shutdown_signal):
    with running_sidecar(tmp_path) as (process, port):
        process.send_signal(shutdown_signal)
        return_code = process.wait(timeout=10)

        # Uvicorn 0.32 conclui o lifespan e depois reergue o sinal capturado;
        # por isso -SIGTERM/-SIGINT também representam shutdown limpo.
        assert return_code in {0, -shutdown_signal}
        with pytest.raises(httpx.HTTPError):
            httpx.get(
                f"http://127.0.0.1:{port}/health",
                headers={"Authorization": f"Bearer {TOKEN}"},
                timeout=0.5,
            )
