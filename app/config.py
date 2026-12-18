import os
from pathlib import Path

VAULT_PATH = Path(os.getenv("VAULT_PATH", "./vault")).resolve()
DB_PATH = Path(os.getenv("DB_PATH", "./data/index.db")).resolve()

# 0/1 para manter o parse simples; o watcher é opcional em testes.
WATCHER_ENABLED = os.getenv("WATCHER_ENABLED", "1") == "1"
WATCHER_POLLING = os.getenv("WATCHER_POLLING", "0") == "1"

# O Tauri define um token por abertura. Sem ele, dev/Docker segue sem auth.
API_TOKEN = os.getenv("API_TOKEN")
