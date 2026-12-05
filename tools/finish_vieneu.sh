#!/bin/sh
# Re-film a story with the VieNeu-TTS voice made on your own computer (vieneu/lam_giong.py).
# usage: finish_vieneu.sh <story-id> giong_<id>.zip "<output name>.mp4"
set -e
. "$(dirname "$0")/env.sh"
[ -f "timing/$1.lines.json" ] || $PY tools/dumplines.py "$1"
$PY tools/vo_from_wavs.py "$1" "$2"
$PY tools/capture.py "$1"
$PY tools/audio.py "$1" 60
tools/final.sh "$1" "$3"
