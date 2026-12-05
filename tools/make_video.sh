#!/bin/sh
# Story JSON (stories/<id>.json) -> out/<name>.mp4 with placeholder voice (sherpa-onnx), music and SFX.
# usage: make_video.sh <story-id> "<output name>.mp4"
set -e
. "$(dirname "$0")/env.sh"
ID=$1; NAME=$2
rm -f "timing/$ID.json"
$PY tools/dumplines.py "$ID"      # read the VO lines + timing slots from the compiled story
$PY tools/vo.py "$ID"             # synthesize the voice-over, write timing/<id>.json + audio/<id>_vo.wav
$PY tools/capture.py "$ID"        # film 30 fps frames scene by scene -> render/<id>/sNN.mp4
$PY tools/audio.py "$ID" 60       # music + SFX + voice mix -> render/<id>/mix.wav
tools/final.sh "$ID" "$NAME"
