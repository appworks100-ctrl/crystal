from playwright.sync_api import sync_playwright
import subprocess
import os; R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..',''); cry=open(R+'ext/crystals.svg').read(); ic=open(R+'icon.svg').read()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for n,w,h,body in [('side',164,314,f'<div style="position:absolute;left:-10px;bottom:-6px;width:330px;opacity:.85">{cry}</div><div style="position:absolute;left:50px;top:34px;width:64px">{ic}</div>'),
                     ('head',150,57,f'<div style="position:absolute;right:12px;top:8px;width:41px">{ic}</div>')]:
        pg=b.new_page(viewport=dict(width=w,height=h),device_scale_factor=1)
        bg='linear-gradient(160deg,#0f4a60,#061a24)' if n=='side' else '#fff'
        pg.set_content(f'<body style="margin:0;overflow:hidden;background:{bg};height:{h}px;position:relative">{body}'); pg.screenshot(path=f'/tmp/{n}.png')
        subprocess.run(['convert',f'/tmp/{n}.png','-alpha','off','-type','TrueColor',f'BMP3:{R}setup/{n}.bmp'],check=True)
    pg=b.new_page(viewport=dict(width=1000,height=860)); pg.goto('file:///tmp/stage/activate.html'); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/act.png')
    b.close()
