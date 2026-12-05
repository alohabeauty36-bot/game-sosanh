#!/bin/sh
# Join the filmed scene files and the mixed soundtrack into the final MP4 (loudness -14 LUFS for TikTok).
# usage: final.sh <story-id> "<output name>.mp4"
set -e
. "$(dirname "$0")/env.sh"
D="$ROOT/render/$1"
ls "$D"/s*.mp4 | grep -v tmp | sort | sed "s|^|file '|;s|$|'|" > "$D/list.txt"
ffmpeg -v error -y -f concat -safe 0 -i "$D/list.txt" -c copy "$D/video.mp4"
ffmpeg -v error -y -i "$D/video.mp4" -i "$D/mix.wav" -map 0:v -map 1:a -c:v copy -af "loudnorm=I=-14:TP=-1.5:LRA=11" -c:a aac -b:a 192k -ar 44100 -shortest -movflags +faststart "$ROOT/out/$2"
ffprobe -v error -show_entries format=duration:stream=codec_name,width,height,r_frame_rate -of compact "$ROOT/out/$2"
