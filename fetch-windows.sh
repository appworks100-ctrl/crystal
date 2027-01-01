#!/bin/bash
# Downloads and verifies the programs bundled on Windows, in the layout build.sh expects.
set -e
. "$(dirname "$0")/versions.env"; LIC="$(cd "$(dirname "$0")" && pwd)/fetch-licenses.sh"
O=${DL:-/tmp/dl}; mkdir -p $O/x $O/s $O/ff; cd $O; G=https://github.com; D=deno-x86_64-pc-windows-msvc.zip; FF=ffmpeg-$FFVER-win64-gpl-shared.zip
get() { curl -sSLf --retry 3 -o "$1" "$2"; }
get yt-dlp.exe $G/yt-dlp/yt-dlp/releases/download/$YTDLP/yt-dlp.exe
get s1 $G/yt-dlp/yt-dlp/releases/download/$YTDLP/SHA2-256SUMS; grep " yt-dlp.exe\$" s1 | sha256sum -c
get $D $G/denoland/deno/releases/download/$DENO/$D
# the Windows checksum file is Get-FileHash output, so compare the hash itself
get s2 $G/denoland/deno/releases/download/$DENO/$D.sha256sum
grep -qi "$(sha256sum $D | cut -d' ' -f1)" s2; unzip -qo $D -d x
get $FF $G/yt-dlp/FFmpeg-Builds/releases/download/$FFTAG/$FF
get s3 $G/yt-dlp/FFmpeg-Builds/releases/download/$FFTAG/checksums.sha256; grep " $FF\$" s3 | sha256sum -c
unzip -qo $FF -d ff; cp ff/*/bin/* ff/*/LICENSE.txt s/
"$LIC" $O/licenses
