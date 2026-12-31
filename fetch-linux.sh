#!/bin/bash
# Downloads and verifies the bundled programs. Usage: ./fetch-linux.sh amd64|arm64
set -e
case $1 in amd64) Y=yt-dlp_linux D=x86_64 F=linux64;; arm64) Y=yt-dlp_linux_aarch64 D=aarch64 F=linuxarm64;; *) exit 2;; esac
O=${DL:-/tmp/dl}/$1; mkdir -p $O/ff; cd $O; G=https://github.com; FF=ffmpeg-master-latest-$F-gpl.tar.xz
get() { curl -sSLf -o "$1" "$2"; }
get $Y $G/yt-dlp/yt-dlp/releases/latest/download/$Y
get s1 $G/yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS; grep " $Y\$" s1 | sha256sum -c; mv $Y yt-dlp
get deno-$D-unknown-linux-gnu.zip $G/denoland/deno/releases/latest/download/deno-$D-unknown-linux-gnu.zip
get s2 $G/denoland/deno/releases/latest/download/deno-$D-unknown-linux-gnu.zip.sha256sum; sha256sum -c s2; unzip -qo deno-*.zip
get $FF $G/yt-dlp/FFmpeg-Builds/releases/download/latest/$FF
get s3 $G/yt-dlp/FFmpeg-Builds/releases/download/latest/checksums.sha256; grep " $FF\$" s3 | sha256sum -c; tar xf $FF -C ff --strip 1
chmod +x yt-dlp deno
