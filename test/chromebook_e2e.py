"""Runs the extension that the engine hands out against that engine.
Usage: chromebook_e2e.py <unzipped extension> <start page link>"""
import os,shutil,subprocess,sys,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
ext,start=sys.argv[1:3]; here=Path(__file__).parent; tmp=Path(tempfile.mkdtemp()); T=tmp/'ext'; shots=Path(os.environ.get('SHOTS',tmp)); dl=tmp/'home'/'Downloads'; dl.mkdir(parents=True)
shutil.copytree(ext,T); p=T/'content.js'; p.write_text(p.read_text().replace('mode: "closed"','mode: "open"'))
prof=tmp/'prof'; (prof/'Default').mkdir(parents=True)
(prof/'Default'/'Preferences').write_text('{"download":{"default_directory":"%s","prompt_for_download":false}}'%dl)
srv=subprocess.Popen([sys.executable,'-m','http.server','8099','--bind','127.0.0.1','-d',str(here/'site')],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
def files(): return sorted(str(f.relative_to(dl)) for f in dl.rglob('*') if f.is_file())
try:
  with sync_playwright() as pw:
    # accept_downloads must stay unmanaged so that chrome.downloads writes where a real browser would
    c=pw.chromium.launch_persistent_context(str(prof),executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'),headless=False,ignore_default_args=['--disable-extensions'],args=[f'--load-extension={T}',f'--disable-extensions-except={T}','--no-sandbox','--no-proxy-server'],viewport={'width':1100,'height':900}); c.set_default_timeout(15000)
    for _ in range(40):
      if any('dashboard' in x.url for x in c.pages): break
      c.pages[0].wait_for_timeout(250)
    dash=[x for x in c.pages if 'dashboard' in x.url][0]; dash.wait_for_timeout(1500)
    cdp=c.new_cdp_session(dash); cdp.send('Browser.setDownloadBehavior',{'behavior':'default'})
    print('sys:',dash.evaluate("document.querySelector('#sys').innerText").split('\n')); print('notice:',dash.inner_text('#notice'))
    sw=c.service_workers[0]; sw.on('console',lambda m:print('SW',m.text))
    pg=c.new_page(); pg.goto('http://127.0.0.1:8099/'); pg.wait_for_timeout(2500); print('buttons:',pg.locator('.gem').count())
    pg.screenshot(path=shots/'button.png')
    # the picker with the most qualities makes the most useful screenshot
    best=0
    for i in range(pg.locator('.gem').count()):
      pg.locator('.gem').nth(i).click(); pg.locator('.row').first.wait_for(); n=pg.locator('.row').count()
      if n>best: best=n; pg.screenshot(path=shots/'picker.png')
      pg.keyboard.press('Escape'); pg.wait_for_timeout(500)
    print('most rows:',best)
    pg.locator('.gem').nth(0).click(); pg.locator('.row').first.wait_for(); print('panel:',pg.locator('.panel').inner_text().split('\n'))
    pg.locator('.row').first.click()
    if os.environ.get('DEBUG'): pg.wait_for_timeout(7000); print(sw.evaluate("Promise.all([chrome.storage.session.get(['moves','jobs','jobsError']),chrome.downloads.search({})]).then(x=>JSON.stringify(x))"),pg.locator('.panel').inner_text())
    pg.get_by_text('اكتمل التحميل').wait_for(); pg.screenshot(path=shots/'page.png'); print('after video:',files())
    pg.keyboard.press('Escape')
    dash.bring_to_front(); dash.fill('#url','http://127.0.0.1:8099/master.m3u8'); dash.click('#fetch'); dash.locator('#found .q').first.wait_for(); print('hls:',dash.locator('#found').inner_text().split('\n')); dash.locator('#found .q').first.click()
    dash.locator('.job.done').nth(1).wait_for()
    dash.click('nav >> text=الإعدادات'); dash.fill('#folder','../My: Clips'); dash.locator('#folder').blur(); dash.wait_for_timeout(500); print('browse hidden:',dash.locator('#browse').is_hidden())
    dash.screenshot(path=shots/'settings.png'); dash.click('nav >> text=التحميلات')
    dash.fill('#url','http://127.0.0.1:8099/song.mp3'); dash.click('#fetch'); dash.locator('#found .q',has_text='MP3').click(); dash.locator('.job.done').nth(2).wait_for(); dash.screenshot(path=shots/'dash.png')
    print('all:',files())
    print('saved:',sw.evaluate("chrome.storage.local.get('saved').then(x=>Object.keys(x.saved).length)"),'downloads:',sw.evaluate("chrome.downloads.search({}).then(x=>x.map(d=>[d.state,d.filename.split('/').slice(-2).join('/')]))"))
    p2=c.new_page(); p2.goto(start,wait_until='commit'); p2.wait_for_timeout(1500); print('app icon opens:',p2.url)
    pop=c.new_page(); pop.set_viewport_size({'width':380,'height':600}); pop.goto(dash.url.split('dashboard')[0]+'popup.html'); pop.wait_for_timeout(700); pop.screenshot(path=shots/'popup.png')
    if os.environ.get('STOP_ENGINE'):
      subprocess.run(os.environ['STOP_ENGINE'],shell=True); dash.bring_to_front(); dash.click('nav >> text=حالة'); dash.click('#check'); dash.locator('#broken').wait_for(); print('engine off:',dash.inner_text('#brokenText'))
    c.close()
finally: srv.kill(); shutil.rmtree(tmp,ignore_errors=True)
