#!/bin/bash
# Builds CrystalSetup.exe. DL is filled by fetch-windows.sh.
set -e
cd "$(dirname "$0")"; DL=${DL:-/tmp/dl}; STAGE=/tmp/stage; OUT=${OUT:-$PWD/out/CrystalSetup.exe}
rm -rf $STAGE; mkdir -p $STAGE/bin out
(cd host && GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o $STAGE/crystal-host.exe .)
cp -r ext $STAGE/extension; cp crystal.ico setup/activate.html setup/com.local.ytdlp_sender.json setup/LICENSES.txt $STAGE/
cp -r $DL/licenses $STAGE/licenses
cp $DL/yt-dlp.exe $DL/x/deno.exe $DL/s/{ffmpeg,ffprobe}.exe $DL/s/*.dll $STAGE/bin/; cp $DL/s/LICENSE.txt $STAGE/FFMPEG-LICENSE.txt
makensis -V2 ${FAST:+-DFAST} -DSTAGE=$STAGE -DOUT="$OUT" setup/setup.nsi
ls -la "$OUT"
