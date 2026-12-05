#!/bin/sh
# YouTube long video: title cards + several shorts side by side on a 16:9 canvas, with chapter list.
# usage: compile_long.sh "<out name>" "<video1.mp4>[::Tiêu đề]" "<video2.mp4>[::Tiêu đề]" ...
set -e
. "$(dirname "$0")/env.sh"
FONT="$ROOT/tools/fonts/Montserrat.ttf"
OUT="$1"; shift; T=$(mktemp -d); i=0; t=0; CH="$ROOT/out/${OUT%.mp4} - chuong.txt"; : > "$CH"
for V in "$@"; do
  i=$((i+1)); case "$V" in *::*) TITLE="${V#*::}"; V="${V%%::*}";; *) TITLE=$(basename "$V" .mp4);; esac
  ffmpeg -v error -y -f lavfi -i color=c=0x10142a:s=1920x1080:d=2 -f lavfi -i anullsrc=r=44100:cl=stereo -t 2 \
    -vf "drawtext=fontfile=$FONT:text='Phần $i':fontcolor=0xffd23f:fontsize=90:x=(w-tw)/2:y=h/2-120,drawtext=fontfile=$FONT:text='$TITLE':fontcolor=white:fontsize=64:x=(w-tw)/2:y=h/2+10" \
    -c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p -r 30 -c:a aac -b:a 192k -shortest "$T/c$i.mp4"
  ffmpeg -v error -y -i "$V" -filter_complex "[0:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,boxblur=30:5,eq=brightness=-0.15[bg];[0:v]scale=-2:1080[fg];[bg][fg]overlay=(W-w)/2:0" \
    -c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p -r 30 -c:a aac -b:a 192k -ar 44100 "$T/v$i.mp4"
  printf "%02d:%02d %s\n" $((t/60)) $((t%60)) "$TITLE" >> "$CH"
  t=$((t + 2 + $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$T/v$i.mp4" | cut -d. -f1)))
  echo "file '$T/c$i.mp4'" >> "$T/list.txt"; echo "file '$T/v$i.mp4'" >> "$T/list.txt"
done
ffmpeg -v error -y -f concat -safe 0 -i "$T/list.txt" -c copy -movflags +faststart "$ROOT/out/$OUT"
echo "-> out/$OUT ; chapters -> $CH"; cat "$CH"
