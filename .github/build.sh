#!/bin/bash
# Builds all three packages and checks their contents. Runs in the release workflow.
set -ex
export DL=/tmp/dl
./fetch-windows.sh
./build.sh
python3 test/scan.py /tmp/stage
for a in amd64 arm64; do
  ./fetch-linux.sh $a
  ./build-linux.sh $a
  x=/tmp/unpacked-$a; dpkg-deb -R out/crystal_*_$a.deb $x; python3 test/scan.py $x
done
test/media.sh $DL/amd64/ff/bin/ffmpeg
ls -l out
