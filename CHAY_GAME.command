#!/bin/bash
# GAME SO SÁNH — Mac: bấm đúp file này. Linux: chạy  bash CHAY_GAME.command
# Tự tải phần mềm (nếu chỉ có file này), tự kiểm tra/cài môi trường, rồi mở TRÌNH DUYỆT — mọi thao tác làm trên trang web.
HERE="$(cd "$(dirname "$0")" && pwd)"
APP="$HERE"
if [ ! -f "$APP/src/engine.js" ]; then
  APP="$HERE/game-sosanh"
  if [ ! -f "$APP/src/engine.js" ]; then
    echo "[1/3] Chưa có phần mềm — đang tải từ GitHub…"
    TMP="$(mktemp -d)"
    curl -L -o "$TMP/main.zip" https://github.com/alohabeauty36-bot/game-sosanh/archive/refs/heads/main.zip && \
      (cd "$TMP" && unzip -q main.zip) && mv "$TMP/game-sosanh-main" "$APP"
    rm -rf "$TMP"
    [ -f "$APP/src/engine.js" ] || { echo "Không tải được phần mềm. Kiểm tra Internet."; read -r -p "Enter để đóng"; exit 1; }
  fi
fi
cd "$APP" || exit 1
PY=""
for c in python3.12 python3.11 python3.13 python3 python; do
  if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(0 if sys.version_info >= (3,10) else 1)' 2>/dev/null; then PY="$c"; break; fi
done
if [ -z "$PY" ]; then
  echo "Cần Python 3.10 trở lên."
  if [ "$(uname)" = "Darwin" ]; then echo "Tải tại https://www.python.org/downloads/macos/ rồi bấm lại file này."; open "https://www.python.org/downloads/macos/"
  else echo "Ubuntu/Debian: sudo apt install python3 python3-venv"; fi
  read -r -p "Enter để đóng"; exit 1
fi
export PYTHONUTF8=1 PYTHONIOENCODING=utf-8
echo "Trình duyệt sẽ tự mở. Mọi thao tác làm trên trang web — giữ cửa sổ này mở (có thể thu nhỏ)."
"$PY" tools/gss.py "$@"
