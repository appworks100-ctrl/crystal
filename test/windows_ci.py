"""Installs CrystalSetup.exe silently, talks to the engine as the browser would, downloads local media, uninstalls.
Usage: windows_ci.py <CrystalSetup.exe>"""
import functools,json,os,struct,subprocess,sys,tempfile,threading,time,winreg
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
local=Path(os.environ['LOCALAPPDATA']); inst=local/'Programs'/'Crystal'
subprocess.run([sys.argv[1],'/S'],check=True,timeout=600)
for n in ['crystal-host.exe','extension/manifest.json','bin/yt-dlp.exe','bin/deno.exe','bin/ffmpeg.exe','bin/ffprobe.exe','licenses/deno-LICENSE.md','FFMPEG-LICENSE.txt','uninstall.exe']:
    assert (inst/n).is_file(),n
for b in ['Google\\Chrome','Microsoft\\Edge']:
    v=winreg.QueryValue(winreg.HKEY_CURRENT_USER,f'Software\\{b}\\NativeMessagingHosts\\com.local.ytdlp_sender'); assert Path(v).is_file(),v
print('installed')
class Q(SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory=str(Path(__file__).parent/'site')))
threading.Thread(target=srv.serve_forever,daemon=True).start(); url=f'http://127.0.0.1:{srv.server_port}/'
p=subprocess.Popen([str(inst/'crystal-host.exe')],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
def rpc(**m):
    b=json.dumps(dict(id=1,**m)).encode(); p.stdin.write(struct.pack('<I',len(b))+b); p.stdin.flush()
    r=json.loads(p.stdout.read(struct.unpack('<I',p.stdout.read(4))[0])); assert r['ok'],r; return r
r=rpc(action='ping'); print('ping',r['hostVersion'],'yt-dlp',r['version']); assert r['version'] and r['ffmpeg'] and r['deno']
r=rpc(action='formats',url=url+'master.m3u8'); got=[q['label'] for q in r['qualities']]; print('qualities',got); assert got==[1080,720,360]
out=tempfile.mkdtemp()
def download(u,quality):
    i=rpc(action='download',url=u,quality=quality,folder=out,autoUpdate=False)['job']['id']
    for _ in range(180):
        j=[j for j in rpc(action='status')['jobs'] if j['id']==i][0]
        if j['status'] in ('done','error','canceled'): break
        time.sleep(1)
    assert j['status']=='done' and Path(j['file']).stat().st_size>1000,j; print('downloaded',Path(j['file']).name)
download(url+'master.m3u8','720'); download(url+'song.mp3','audio')
p.stdin.close(); p.wait(30); srv.shutdown()
subprocess.run([str(inst/'uninstall.exe'),'/S'],check=True)
for _ in range(60):
    if not (inst/'crystal-host.exe').exists(): break
    time.sleep(1)
assert not (inst/'crystal-host.exe').exists() and not (inst/'bin').exists(); print('uninstalled')
