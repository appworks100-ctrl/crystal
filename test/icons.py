import subprocess,sys
from playwright.sync_api import sync_playwright
import os; R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..',''); svg=open(R+'icon.svg').read()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':256,'height':256})
    for n in (16,32,48,128,256):
        pg.set_content(f'<body style="margin:0"><div style="width:{n}px;height:{n}px">{svg}</div>')
        pg.screenshot(path=f'{R}icon{n}.png' if n==256 else f'{R}ext/icons/icon{n}.png',clip=dict(x=0,y=0,width=n,height=n),omit_background=True)
    b.close()
