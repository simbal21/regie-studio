#!/bin/bash
# Creates the environments and downloads the models into modelle/. If the download breaks off: just start again. Finished files stay, the started one continues (only with Kimodo, about 3 GB, it starts over).
# Usage: werkzeuge/modelle-laden.sh [engine] [video | video-wan | video-ltx23] [bewegung]    without arguments what a film needs (engine, video, bewegung), about 47 GB
# video: LTX-2.5 with its own text model, about 44 GB. Once by hand beforehand:
#   accept the license at https://huggingface.co/dgrauet/ltx-2.5-mlx-q8, then log in with: uvx --from huggingface_hub==1.17.0 hf auth login
# video-wan and video-ltx23 only when you name them.
# video-wan: only the small video model, about 17 GB, without LTX and Gemma. Enough for "film alles --profil leicht".
# video-ltx23: LTX-2.3 with Gemma, about 39 GB, no login, for "film alles --profil ltx23" and the slots "schnell" and "voll".
# Licenses are listed in THIRD_PARTY.md.
set -euo pipefail
cd "$(dirname "$0")/.."
source werkzeuge/stufen.sh
vorab
ANMELDUNG="${HF_TOKEN_PATH:-${HF_HOME:-$HOME/.cache/huggingface}/token}" # where "hf auth login" puts it; HF_HOME points elsewhere in a moment
# If LTX-2.5 is already complete, the rest needs no login. It is checked before anything else, otherwise it breaks off midway
laedt25() { will video-ltx25 && { [ -n "${TROCKEN:-}" ] || node src/bereit.js fehlt ltx-2.5-q8; }; }
if laedt25; then
  if [ -z "${TROCKEN:-}${HF_TOKEN:-}" ] && [ ! -s "$ANMELDUNG" ]; then
    echo "LTX-2.5 is only available when logged in. First accept the license at https://huggingface.co/dgrauet/ltx-2.5-mlx-q8, then: uvx --from huggingface_hub==1.17.0 hf auth login" >&2; exit 1
  fi
fi
export HF_HUB_DISABLE_TELEMETRY=1 HF_HUB_DISABLE_XET=1 HF_HOME="$PWD/modelle/hf-cache"
# Pinned version, also for the login: newer ones restart a broken file from the beginning, and some files here are many GB. Tried with 1.17.0 (continues) and 2.8.0 (starts over)
hf() { tu uvx --from huggingface_hub==1.17.0 hf "$@"; }
hf25() { HF_TOKEN_PATH="$ANMELDUNG" hf download dgrauet/ltx-2.5-mlx-q8 --revision 746ca9aacb697d2c739f544d68b584214dedcc75 --local-dir modelle/ltx-2.5-q8 "$@"; }
# One small file first: whether the license is accepted only shows on download, and nothing should be set up by then
if laedt25 && ! hf25 embedded_config.json; then
  echo "LTX-2.5 cannot be downloaded, the reason is above. If it says \"Access denied\" or \"gated\": accept the license at https://huggingface.co/dgrauet/ltx-2.5-mlx-q8 with the same account, then run the same command again. Otherwise the network is usually missing." >&2; exit 1
fi
werkzeuge/umgebungen.sh "${STUFEN[@]}"
if laedt25; then
  # Only what is needed: the whole package is about 75 GB
  hf25 \
    --include "*.json" --include "chat_template.jinja" --include "LICENSE" --include "README.md" --include "text_encoder.safetensors" --include "connector.safetensors" \
    --include "transformer-distilled.safetensors" --include "vae_*_conv.safetensors" --include "audio_vae.safetensors" --include "vocoder.safetensors" --include "spatial_upscaler_x2_v1_0.safetensors"
fi
if will video-ltx23; then
  hf download dgrauet/ltx-2.3-mlx-q8 --local-dir modelle/ltx-2.3-q8 \
    --exclude "*transformer-dev*" --exclude "transformer-distilled.safetensors" --exclude "*distilled-lora*" \
    --exclude "*x1_5*" --exclude "*temporal_upscaler*" --exclude "*.mp4"
  hf download mlx-community/gemma-3-12b-it-4bit --local-dir modelle/gemma-3-12b-4bit
fi
if will video-ltx23 || will video-ltx25; then
  hf download Lightricks/LTX-2.3-22b-IC-LoRA-Union-Control --local-dir modelle/ltx-union-control
fi
if will video-wan; then
  hf download FastVideo/FastMetal-5B-QAD --local-dir modelle/fastmetal-5b --exclude "vae/*.safetensors"
  for f in safetensors/taew2_2.safetensors safetensors/taew2_2_super.safetensors LICENSE; do
    tu curl -fL --create-dirs -o "modelle/taehv/${f##*/}" "https://raw.githubusercontent.com/madebyollin/taehv/9055eee0391548d1787938d040a161cbe396bf98/$f"
  done
fi
if malt; then
  hf download apple/coreml-depth-anything-v2-small --local-dir modelle/depth-anything-v2-small --include "DepthAnythingV2SmallF16.mlpackage/*" --include "README.md"
fi
if will bewegung; then
  tu .venv/bin/kimodo-mlx download --text-encoder qwen --model soma-rp-v1.2 --models-dir modelle/kimodo
fi
# Only the check says whether everything is really there
tu node src/bereit.js "${STUFEN[@]}"
