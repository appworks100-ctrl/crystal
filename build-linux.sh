#!/bin/bash
# Builds crystal_<version>_<arch>.deb for Chromebooks. Usage: ./build-linux.sh amd64|arm64
# DL/<arch> holds the verified yt-dlp, deno, ff/bin/ffmpeg and ff/bin/ffprobe, see fetch-linux.sh.
set -e
cd "$(dirname "$0")"; ARCH=$1; DL=${DL:-/tmp/dl}/$ARCH; W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
VERSION=$(python3 -c 'import json;print(json.load(open("ext/manifest.json"))["version"])')
R=$W/root; A=$R/opt/crystal; mkdir -p $A/bin $R/usr/share/applications $R/usr/share/icons/hicolor/128x128/apps $R/usr/lib/systemd/user $R/usr/share/doc/crystal $W/control out
(cd host && GOOS=linux GOARCH=$ARCH CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o $A/crystal-host .)
cp -r ext $A/extension
# Saving into the Chromebook's own Downloads folder needs two more permissions than on Windows
python3 - $A/extension/manifest.json <<'P'
import json,sys
m=json.load(open(sys.argv[1])); m["permissions"]=[p for p in m["permissions"] if p!="nativeMessaging"]+["downloads","downloads.open"]
json.dump(m,open(sys.argv[1],"w"),ensure_ascii=False,indent=2)
P
cp $DL/yt-dlp $DL/deno $DL/ff/bin/ffmpeg $DL/ff/bin/ffprobe $A/bin/; chmod 755 $A/bin/* $A/crystal-host
cp -r $DL/licenses $R/usr/share/doc/crystal/licenses
cp linux/crystal.desktop $R/usr/share/applications/; cp linux/crystal.service $R/usr/lib/systemd/user/
cp ext/icons/icon128.png $R/usr/share/icons/hicolor/128x128/apps/crystal.png
cp setup/LICENSES.txt $R/usr/share/doc/crystal/; cp $DL/ff/LICENSE.txt $R/usr/share/doc/crystal/FFMPEG-LICENSE.txt
cat > $W/control/control <<C
Package: crystal
Version: $VERSION
Architecture: $ARCH
Maintainer: appworks100-ctrl <appworks100-ctrl@users.noreply.github.com>
Installed-Size: $(du -sk $R | cut -f1)
Depends: libc6 (>= 2.28)
Recommends: xdg-utils
Section: net
Priority: optional
Homepage: https://github.com/appworks100-ctrl/crystal-video-downloader-chrome-extension
Description: Crystal video and audio downloader for Chromebooks
 Local download engine for the Crystal Chrome extension.
 Bundles yt-dlp, FFmpeg and Deno.
C
cp linux/postinst linux/prerm $W/control/; chmod 755 $W/control/postinst $W/control/prerm
T="--owner=0 --group=0 --numeric-owner --sort=name"
tar $T -C $W/control -cf - . | xz -9 > $W/control.tar.xz
# ffmpeg and ffprobe are nearly the same file: a dictionary larger than ffmpeg stores the shared part once
tar $T -C $R -cf - . | xz --lzma2=preset=${FAST:-6},dict=256MiB > $W/data.tar.xz
echo 2.0 > $W/debian-binary; OUT=$PWD/out/crystal_${VERSION}_$ARCH.deb; rm -f $OUT
(cd $W && ar rc $OUT debian-binary control.tar.xz data.tar.xz); ls -la $OUT
