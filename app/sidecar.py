"""Ponto de entrada do backend empacotado para o aplicativo desktop."""

import errno
import logging
import os
import threading

import uvicorn

from app.main import create_app

logger = logging.getLogger(__name__)


def monitor_parent(server: uvicorn.Server, parent_pid: int) -> None:
    """Encerra o server se o processo que o iniciou desaparecer.

    O PyInstaller onefile cria um processo filho próprio. Assim, monitorar
    apenas o pai imediato não basta; verificamos o PID do Tauri informado pelo
    app. Se ele morrer, pedimos shutdown gracioso ao Uvicorn (mesmo caminho de
    SIGTERM/SIGINT: lifespan para o watcher e fecha as conexões).
    """
    while not server.should_exit:
        try:
            os.kill(parent_pid, 0)
        except ProcessLookupError:
            logger.warning(
                "Processo pai %s terminou; encerrando o sidecar.", parent_pid
            )
            server.should_exit = True
            return
        except OSError as exc:
            if exc.errno != errno.ESRCH:
                logger.warning(
                    "Não foi possível monitorar o pai %s: %s", parent_pid, exc
                )
                return
        threading.Event().wait(0.25)


def main() -> None:
    # O Tauri sempre fornece estes valores. Os defaults mantêm `python -m
    # app.sidecar` útil em desenvolvimento sem duplicar a configuração.
    port = int(os.getenv("PORT", "8000"))
    token = os.getenv("API_TOKEN")
    app = create_app(
        vault_path=os.getenv("VAULT_PATH"),
        db_path=os.getenv("DB_PATH"),
        # O sidecar roda fora do Docker: inotify/FSEvents evitam polling.
        watcher_polling=False,
        api_token=token,
    )
    config = uvicorn.Config(
        app,
        host="127.0.0.1",
        port=port,
        # Caminhos de notas não precisam ficar no backend.log em toda request.
        access_log=False,
        lifespan="on",
    )
    server = uvicorn.Server(config)
    # Server.run instala handlers de SIGTERM/SIGINT na thread principal. O
    # shutdown aguarda o lifespan, que para o Observer, cancela timers e fecha
    # a conexão do watcher antes de o processo sair.
    parent_pid = int(os.getenv("PARENT_PID", "0"))
    if parent_pid > 0:
        threading.Thread(
            target=monitor_parent,
            args=(server, parent_pid),
            name="vaultbase-parent-monitor",
            daemon=True,
        ).start()
    server.run()


if __name__ == "__main__":
    main()
