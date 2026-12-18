#!/usr/bin/env bash
set -euo pipefail

# PyInstaller congela o Python da máquina atual: não faz cross-compile.
# Gere o sidecar Linux no Linux e o sidecar macOS no macOS.
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PYTHON="${PYTHON:-$ROOT_DIR/.venv/bin/python}"
TARGET_TRIPLE="$(rustc -vV | sed -n 's/^host: //p')"
OUTPUT_DIR="$ROOT_DIR/frontend/src-tauri/binaries"
BUILD_DIR="$ROOT_DIR/.build/sidecar"
OUTPUT="$OUTPUT_DIR/vaultbase-backend-$TARGET_TRIPLE"

if [[ ! -x "$PYTHON" ]]; then
  echo "Python não encontrado em $PYTHON. Crie .venv e instale requirements-dev.txt." >&2
  exit 1
fi
if [[ -z "$TARGET_TRIPLE" ]]; then
  echo "Não foi possível descobrir o target triple com rustc -vV." >&2
  exit 1
fi
if ! "$PYTHON" -c 'import PyInstaller' 2>/dev/null; then
  echo "PyInstaller ausente: rode '$PYTHON -m pip install -r requirements-dev.txt'." >&2
  exit 1
fi

case "$(uname -s)" in
  Linux)
    WATCHDOG_IMPORTS=(
      --hidden-import=watchdog.observers.inotify
      --hidden-import=watchdog.observers.inotify_buffer
    )
    ;;
  Darwin)
    WATCHDOG_IMPORTS=(--hidden-import=watchdog.observers.fsevents)
    ;;
  *)
    echo "Sistema não suportado: o escopo desktop é Linux e macOS." >&2
    exit 1
    ;;
esac

mkdir -p "$OUTPUT_DIR" "$BUILD_DIR"
"$PYTHON" -m PyInstaller \
  --noconfirm \
  --clean \
  --onefile \
  --name vaultbase-backend \
  --paths "$ROOT_DIR" \
  --distpath "$BUILD_DIR/dist" \
  --workpath "$BUILD_DIR/work" \
  --specpath "$BUILD_DIR" \
  --hidden-import=uvicorn.logging \
  --hidden-import=uvicorn.loops.auto \
  --hidden-import=uvicorn.loops.asyncio \
  --hidden-import=uvicorn.loops.uvloop \
  --hidden-import=uvicorn.protocols.http.auto \
  --hidden-import=uvicorn.protocols.http.h11_impl \
  --hidden-import=uvicorn.protocols.http.httptools_impl \
  --hidden-import=uvicorn.protocols.websockets.auto \
  --hidden-import=uvicorn.protocols.websockets.websockets_impl \
  --hidden-import=uvicorn.lifespan.on \
  --hidden-import=uvicorn.lifespan.off \
  "${WATCHDOG_IMPORTS[@]}" \
  "$ROOT_DIR/app/sidecar.py"

cp "$BUILD_DIR/dist/vaultbase-backend" "$OUTPUT"
chmod +x "$OUTPUT"
echo "Sidecar criado: $OUTPUT"
