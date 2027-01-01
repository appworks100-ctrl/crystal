#!/bin/bash
# Synthetic test media (no third party content). Usage: test/media.sh <ffmpeg>
set -e
F=$1; cd "$(dirname "$0")/site"
$F -y -v error -f lavfi -i testsrc2=size=1920x1080:rate=30 -f lavfi -i sine=frequency=440 -t 6 -c:v libvpx-vp9 -b:v 4M -deadline realtime -cpu-used 8 -c:a libopus v1080.mp4
$F -y -v error -f lavfi -i sine=frequency=330 -t 20 -c:a libmp3lame -b:a 128k song.mp3
printf '#EXTM3U\n' > master.m3u8
for s in 1920x1080:5000000 1280x720:2800000 640x360:900000; do
  h=${s%:*}; h=${h#*x}
  $F -y -v error -f lavfi -i testsrc2=size=${s%:*}:rate=30 -f lavfi -i sine=frequency=550 -t 6 -c:v libx264 -preset veryfast -pix_fmt yuv420p -c:a aac -f hls -hls_time 2 -hls_playlist_type vod v$h.m3u8
  printf '#EXT-X-STREAM-INF:BANDWIDTH=%s,RESOLUTION=%s,CODECS="avc1.64001f,mp4a.40.2"\nv%s.m3u8\n' ${s#*:} ${s%:*} $h >> master.m3u8
done
