import os
from pathlib import Path

VAULT_PATH = Path(os.getenv("VAULT_PATH", "./vault")).resolve()
DB_PATH = Path(os.getenv("DB_PATH", "./data/index.db")).resolve()
