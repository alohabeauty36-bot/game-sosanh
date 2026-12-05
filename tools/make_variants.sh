#!/bin/sh
# Hook A/B test: film the base video, then one extra version per entry in story.variants.
# Only the teaser + hook (first 7.6 s) are re-filmed; the body scenes are reused.
# usage: make_variants.sh <story-id> "<base name>"  -> out/<base name> - hook 1.mp4, - hook 2.mp4, ...
set -e
. "$(dirname "$0")/env.sh"
ID=$1; NAME=$2
[ -f "render/$ID/s09.mp4" ] || tools/make_video.sh "$ID" "$NAME - hook 1.mp4"
$PY - "$ID" <<'PY'
import json, sys
sid = sys.argv[1]; s = json.load(open(f'stories/{sid}.json', encoding='utf-8'))
for i, v in enumerate(s.get('variants', [])):
    t = dict(s); t.pop('variants', None)
    for k in ('teaser', 'hook', 'climax'):
        if k in v: t[k] = v[k] if not isinstance(v[k], dict) else {**s.get(k, {}), **v[k]}
    json.dump(t, open(f'stories/{sid}__v{i+2}.json', 'w', encoding='utf-8'), ensure_ascii=False)
PY
for V in $(ls stories/ | grep "^${ID}__v" | sed 's/.json$//'); do
  N=$(echo "$V" | sed 's/.*__v//')
  $PY tools/dumplines.py "$V"
  $PY tools/vo.py "$V"
  $PY tools/capture.py "$V" 0,1
  for f in render/$ID/s*.mp4; do b=$(basename "$f"); case $b in s00.mp4|s01.mp4|*.tmp.mp4) ;; *) cp "$f" "render/$V/$b";; esac; done
  $PY tools/audio.py "$V" 60
  tools/final.sh "$V" "$NAME - hook $N.mp4"
done
