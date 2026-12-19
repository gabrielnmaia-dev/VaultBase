#!/usr/bin/env bash
# Wrapper fino que delega a geração do sidecar para scripts/build_sidecar.py.
# Mantenido para compatibilidade com quem ainda chama o script shell.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PYTHON="${PYTHON:-$ROOT_DIR/.venv/bin/python}"

exec "$PYTHON" "$ROOT_DIR/scripts/build_sidecar.py" "$@"
