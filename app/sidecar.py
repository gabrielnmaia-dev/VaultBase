"""Ponto de entrada do backend empacotado para o aplicativo desktop."""

import os

import uvicorn

from app.main import create_app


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
    server.run()


if __name__ == "__main__":
    main()
