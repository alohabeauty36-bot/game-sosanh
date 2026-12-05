# Shared settings for the shell tools (sourced). ROOT = repo root.
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${GSS_PORT:-8123}"
PY="${PYTHON:-python3}"
mkdir -p "$ROOT/render" "$ROOT/out" "$ROOT/timing" "$ROOT/audio"
cd "$ROOT"
# make sure the game is built and served locally (capture page = index.html + dist/bundle.js)
[ -f dist/bundle.js ] || npm run build >/dev/null
curl -s -o /dev/null "http://localhost:$PORT/index.html" || { (nohup $PY -m http.server "$PORT" >/tmp/gss-http.log 2>&1 &); sleep 1; }
