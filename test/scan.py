"""Fails if an unpacked package holds private keys, access tokens or stray user data. Usage: scan.py <dir>"""
import os,re,sys
bad=re.compile(rb'-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----\s+[A-Za-z0-9+/]{40}|gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{50}')
names=re.compile(r'(^|/)(token|bridge\.json|cookies\.txt|\.env|[^/]+\.(pem|pfx|key))$',re.I)
hits=[]; n=0
for d,_,fs in os.walk(sys.argv[1]):
    for f in fs:
        p=os.path.join(d,f); r=os.path.relpath(p,sys.argv[1]).replace('\\','/'); n+=1
        if names.search(r): hits.append(r)
        # third party binaries carry their own test keys and docs, so read only our files
        if not re.search(r'(^|/)(yt-dlp|deno|ffmpeg|ffprobe|[^/]+\.dll)(\.exe)?$',r) and bad.search(open(p,'rb').read()): hits.append(r)
print('scanned',n,'files'); assert n and not hits,hits
