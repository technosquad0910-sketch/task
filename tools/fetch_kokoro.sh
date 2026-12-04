#!/usr/bin/env bash
# Fetches the Kokoro-82M TTS weights (Apache-2.0) + English voice tensors from
# the npm registry (Hugging Face is not reachable from the build sandbox) and
# sets up a Python venv for tools/gen_voice.py.
#
#   kokoro-q8-shards@1.0.0     model_quantized.onnx of onnx-community/Kokoro-82M-v1.0-ONNX,
#                              split in 6 parts; joined sha256 checked below.
#   kokoro-local-runtime@0.1.0 voices/*.bin = the 28 English voice style tensors
#                              copied from kokoro-js 1.2.1 (hexgrad, Apache-2.0).
#
# Usage: tools/fetch_kokoro.sh [workdir]   (default /tmp/kokoro)
set -euo pipefail
W="${1:-/tmp/kokoro}"
mkdir -p "$W/dl" && cd "$W/dl"
npm pack kokoro-q8-shards@1.0.0 kokoro-local-runtime@0.1.0 >/dev/null
mkdir -p a b
tar xzf kokoro-q8-shards-1.0.0.tgz -C a
tar xzf kokoro-local-runtime-0.1.0.tgz -C b
cat a/package/kokoro-q8.part{0..5}.bin > "$W/kokoro-q8.onnx"
echo "fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478  $W/kokoro-q8.onnx" | sha256sum -c -
rm -rf "$W/voices" && cp -r b/package/voices "$W/voices"
python3 -m venv "$W/venv"
"$W/venv/bin/pip" install -q kokoro-onnx==0.6.1 scipy numpy soundfile
echo "ready: $W/venv/bin/python tools/gen_voice.py --kokoro $W"
