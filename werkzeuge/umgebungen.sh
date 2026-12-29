#!/bin/bash
# Installs packages and Python environments per stage into the project folder (needs uv). Resumable: just start again.
# Usage: werkzeuge/umgebungen.sh [engine] [video | video-ltx23 | video-ltx25 | video-wan] [bewegung]    without arguments engine, video and bewegung
# Separate environments, because each may want a different MLX version.
set -euo pipefail
cd "$(dirname "$0")/.."
source werkzeuge/stufen.sh
vorab
# As a plugin, modelle/ and .venv* are links (src/bereit.js, verbinde). uv and Python remember full paths, so always use the real location.
echt() { if [ -d "$1" ]; then (cd "$1" && pwd -P); else echo "$PWD/$1"; fi; }
MODELLE=$(echt modelle)
export UV_CACHE_DIR="$MODELLE/uv-cache" UV_PYTHON_INSTALL_DIR="$MODELLE/python"
umgebung() { local ort; ort=$(echt "$1"); shift; tu uv venv -q --allow-existing --python 3.13 "$ort"; tu uv pip install -q --python "$ort/bin/python" "$@"; }
if will engine; then
  tu npm install
  if [ "$(sysctl -n hw.optional.arm64 2>/dev/null || true)" = 1 ]; then tu npx playwright-core install chromium-headless-shell
  else tu npx playwright-core install chromium; fi
fi
if will bewegung; then
  umgebung .venv kimodo-mlx==0.2.1
fi
if malt; then
  G=git+https://github.com/dgrauet/ltx-2-mlx@2676343f811b02f42ccfc8cd15114af5e1cfe972
  umgebung .venv-video "ltx-core-mlx @ $G#subdirectory=packages/ltx-core-mlx" "ltx-pipelines-mlx @ $G#subdirectory=packages/ltx-pipelines-mlx" \
    pyobjc-framework-Vision==13.1 pyobjc-framework-Quartz==13.1
fi
echo DONE
