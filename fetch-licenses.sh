#!/bin/bash
# License texts that go into every package. Usage: ./fetch-licenses.sh <dir>
set -e
. "$(dirname "$0")/versions.env"; mkdir -p "$1"; R=https://raw.githubusercontent.com
get() { curl -sSLf --retry 3 -o "$1" "$2"; }
get "$1/yt-dlp-LICENSE.txt" $R/yt-dlp/yt-dlp/$YTDLP/LICENSE
get "$1/yt-dlp-THIRD_PARTY_LICENSES.txt" $R/yt-dlp/yt-dlp/$YTDLP/THIRD_PARTY_LICENSES.txt
get "$1/deno-LICENSE.md" $R/denoland/deno/$DENO/LICENSE.md
get "$1/v8-LICENSE.txt" $R/v8/v8/main/LICENSE
cat > "$1/SOURCES.txt" <<S
Bundled versions: yt-dlp $YTDLP, Deno $DENO, FFmpeg $FFVER (yt-dlp/FFmpeg-Builds $FFTAG).
The corresponding sources are attached to the same release as the packages:
https://github.com/appworks100-ctrl/crystal-video-downloader-chrome-extension/releases
S
