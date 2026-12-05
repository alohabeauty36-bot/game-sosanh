#!/bin/sh
# Tải giọng đọc tạm tiếng Việt (Piper vi_VN vais1000, chạy bằng sherpa-onnx) vào models/
set -e
cd "$(dirname "$0")/.."
mkdir -p models
curl -L -o models/vi.tar.bz2 https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-vi_VN-vais1000-medium.tar.bz2
tar xjf models/vi.tar.bz2 -C models && rm models/vi.tar.bz2
echo "OK: models/vits-piper-vi_VN-vais1000-medium"
