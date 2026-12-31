import json,os,shutil,sys
from playwright.sync_api import sync_playwright
T='/tmp/exttest2'; shutil.rmtree(T,ignore_errors=True); shutil.copytree(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','ext'),T)
s=open(T+'/content.js').read().replace('mode: "closed"','mode: "open"'); open(T+'/content.js','w').write(s)
shutil.rmtree('/tmp/p3',ignore_errors=True)
IMG='data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="%23a66"/></svg>'
vid='<video src="blob:x" style="width:400px;height:225px;background:#222" ></video>'
P={
'https://www.youtube.com/':'<style>a.t{display:inline-block;width:320px;height:180px}</style>'+''.join(f'<ytd-rich-item-renderer><a class=t href="/watch?v=abcdefghi{i:02d}&pp=xx"><img src=\'{IMG}\' width=320 height=180></a><a href="/watch?v=abcdefghi{i:02d}">Title {i}</a></ytd-rich-item-renderer>' for i in range(4)),
'https://www.youtube.com/watch?v=ABCDEFGHIJK&t=5':f'<div id=movie_player>{vid}</div><a href="/watch?v=zzzzzzzzzzz">next</a>',
'https://x.com/home':''.join(f'<article><a href="/u/status/{100+i}">1h</a><div><div>{vid}</div></div><a href="/u/status/{100+i}/analytics">v</a></article>' for i in range(2)),
'https://news.example/':f'<header style="position:fixed;top:0;left:0;right:0;height:80px;background:#ccc;z-index:5"></header><div style="height:300px"></div>{vid}<iframe src="https://player.vimeo.com/video/12345" width=500 height=300></iframe><div style="height:2000px"></div>',
'https://player.vimeo.com/video/12345':'<body style="margin:0"><video src="blob:y" style="width:100%;height:290px;background:#040"></video>',
'https://radio.example/':'<button>play</button><audio src="https://radio.example/live.mp3"></audio>',
}
with sync_playwright() as pw:
  c=pw.chromium.launch_persistent_context('/tmp/p3',executable_path='/usr/bin/google-chrome',headless=False,args=[f'--load-extension={T}',f'--disable-extensions-except={T}'],viewport=dict(width=1000,height=800)); c.set_default_timeout(6000)
  def h(r):
    u=r.request.url
    b=P.get(u) ; r.fulfill(status=200 if b else 404,content_type='text/html',body='<!doctype html><meta charset=utf-8><title>t</title>'+(b or ''),headers={'content-security-policy':"default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-src *; require-trusted-types-for 'script'"})
  c.route('https://**/*',h)
  for _ in range(30):
    if c.service_workers and len(c.pages)>1: break
    c.pages[0].wait_for_timeout(300)
  w=c.service_workers[0]
  w.evaluate("self.asked=[]; getFormats=async(u)=>{asked.push(u);return {ok:true,url:u[0],index:0,total:1,title:'T',qualities:[{value:'1080',label:1080,fps:60,size:5e7,approx:true}],audio:null,hasVideo:true}};0")
  p=c.pages[0]; p.on('pageerror',lambda e:print('ERR',e))
  def go(u,i=0,frame=None,exp=None):
    p.goto(u); p.wait_for_timeout(2300); f=p if not frame else [x for x in p.frames if frame in x.url][0]
    n=f.locator('.gem:visible').count(); f.locator('.gem:visible').nth(i).click(); f.locator('.row').first.wait_for()
    a=w.evaluate("asked.at(-1)"); print('OK ' if a[0]==exp[1] and n==exp[0] else 'BAD',u,n,a)
  go('https://www.youtube.com/',2,exp=(4,'https://www.youtube.com/watch?v=abcdefghi02'))
  go('https://www.youtube.com/watch?v=ABCDEFGHIJK&t=5',exp=(1,'https://www.youtube.com/watch?v=ABCDEFGHIJK'))
  go('https://x.com/home',1,exp=(2,'https://x.com/u/status/101'))
  go('https://news.example/',0,'vimeo',exp=(1,'https://player.vimeo.com/video/12345'))
  p.keyboard.press('Escape')
  print('news top gems',p.locator('.gem:visible').count()); p.evaluate('scrollTo(0,290)'); p.wait_for_timeout(1900)
  b=p.locator('.gem:visible').first.bounding_box() if p.locator('.gem:visible').count() else None; print('under fixed header:',b)
  go('https://radio.example/',exp=(1,'https://radio.example/live.mp3'))
  c.close()
