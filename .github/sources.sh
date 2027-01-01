#!/bin/bash
# Collects the corresponding source of the copyleft programs bundled in the packages.
set -ex
. ./versions.env
S=$PWD/sources; mkdir -p $S /tmp/src; cd /tmp/src; G=https://github.com
curl -sSLf --retry 3 -o $S/yt-dlp-$YTDLP-source.tar.gz $G/yt-dlp/yt-dlp/releases/download/$YTDLP/yt-dlp.tar.gz
git clone -q --depth 1 -b $YTDLP $G/yt-dlp/yt-dlp yt
for p in mutagen certifi; do
  v=$(grep -rhoE "^$p==[0-9][0-9.]*" yt/bundle/requirements | head -1); test -n "$v"
  pip download -q --no-deps --no-binary :all: "$v" -d $S
done
full=$(curl -sSLf -H "Authorization: Bearer $GH_TOKEN" https://api.github.com/repos/FFmpeg/FFmpeg/commits/$FFCOMMIT | python3 -c 'import json,sys;print(json.load(sys.stdin)["sha"])')
curl -sSLf --retry 3 -o $S/ffmpeg-$FFVER-source.tar.gz $G/FFmpeg/FFmpeg/archive/$full.tar.gz
git clone -q $G/yt-dlp/FFmpeg-Builds fb; cd fb; git checkout -q $FFBUILDS_COMMIT
GITHUB_REPOSITORY=yt-dlp/ffmpeg-builds ./download.sh > /tmp/download.log 2>&1 || { tail -n 40 /tmp/download.log; exit 1; }
# build scripts plus the sources of every library they link into FFmpeg
tar --exclude=.git -cf - . | split -b 1900m -d - $S/ffmpeg-libraries-and-build-scripts.tar.part
ls -l $S
