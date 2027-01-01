#!/bin/bash
# Installs the .deb, starts the engine and runs the extension against it in Chromium.
set -ex
cd "$(dirname "$0")/.."
sudo apt-get install -y ./out/crystal_*.deb
test -x /opt/crystal/crystal-host
for p in yt-dlp deno ffmpeg ffprobe; do test -x /opt/crystal/bin/$p; done
test -s /usr/share/doc/crystal/licenses/deno-LICENSE.md
/opt/crystal/bin/yt-dlp --version; /opt/crystal/bin/deno --version; /opt/crystal/bin/ffmpeg -version | head -1
test/media.sh /opt/crystal/bin/ffmpeg
/opt/crystal/crystal-host --serve > /tmp/engine.log 2>&1 &
ENGINE=$!; trap 'kill $ENGINE 2>/dev/null || true' EXIT
for i in $(seq 40); do curl -sf http://127.0.0.1:47653/alive && break; sleep 0.5; done
KEY=$(python3 -c 'import hmac,hashlib,os;t=open(os.path.expanduser("~/.local/share/crystal/token"),"rb").read();print(hmac.new(t,b"start",hashlib.sha256).hexdigest())')
curl -sf -o /tmp/ext.zip "http://127.0.0.1:47653/extension.zip?k=$KEY"
test "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:47653/extension.zip)" = 403
unzip -qo /tmp/ext.zip -d /tmp/ext
export CHROME=$(python3 -c 'from playwright.sync_api import sync_playwright as s;p=s().start();print(p.chromium.executable_path);p.stop()')
mkdir -p shots; SHOTS=$PWD/shots xvfb-run -a python3 test/chromebook_e2e.py /tmp/ext "http://localhost:47653/start?k=$KEY" | tee e2e.log
sudo apt-get remove -y crystal; test ! -e /opt/crystal/crystal-host
