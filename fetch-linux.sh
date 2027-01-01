#!/bin/bash
# Downloads and verifies the bundled programs. Usage: ./fetch-linux.sh amd64|arm64
set -e
. "$(dirname "$0")/versions.env"; LIC="$(cd "$(dirname "$0")" && pwd)/fetch-licenses.sh"
case $1 in amd64) Y=yt-dlp_linux D=x86_64 F=linux64;; arm64) Y=yt-dlp_linux_aarch64 D=aarch64 F=linuxarm64;; *) exit 2;; esac
O=${DL:-/tmp/dl}/$1; mkdir -p $O/ff; cd $O; G=https://github.com; FF=ffmpeg-$FFVER-$F-gpl.tar.xz
get() { curl -sSLf --retry 3 -o "$1" "$2"; }
get $Y $G/yt-dlp/yt-dlp/releases/download/$YTDLP/$Y
get s1 $G/yt-dlp/yt-dlp/releases/download/$YTDLP/SHA2-256SUMS; grep " $Y\$" s1 | sha256sum -c; mv $Y yt-dlp
get deno-$D-unknown-linux-gnu.zip $G/denoland/deno/releases/download/$DENO/deno-$D-unknown-linux-gnu.zip
get s2 $G/denoland/deno/releases/download/$DENO/deno-$D-unknown-linux-gnu.zip.sha256sum; sha256sum -c s2; unzip -qo deno-*.zip
get $FF $G/yt-dlp/FFmpeg-Builds/releases/download/$FFTAG/$FF
get s3 $G/yt-dlp/FFmpeg-Builds/releases/download/$FFTAG/checksums.sha256; grep " $FF\$" s3 | sha256sum -c; tar xf $FF -C ff --strip 1
chmod +x yt-dlp deno
"$LIC" $O/licenses
