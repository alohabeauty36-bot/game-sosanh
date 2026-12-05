#!/bin/sh
# Render many stories in one go.
# usage: batch.sh list.txt   (each line: <story-id>|<output name without .mp4>)
. "$(dirname "$0")/env.sh"
while IFS='|' read -r ID NAME; do
  [ -z "$ID" ] && continue
  echo "=== $ID ==="
  tools/make_video.sh "$ID" "$NAME.mp4" && $PY tools/caption.py "$ID" "out/$NAME - caption.txt"
done < "$1"
