# Japanese cards through the camera, run 1
import re, sys, time
from phone import *
ONLY = sys.argv[1]
def back(): sh('shell', 'input', 'keyevent', '4'); time.sleep(1.5)
boot(); sh('logcat', '-c'); sh('shell', 'monkey', '-p', 'app.pokebinder.local', '1'); see('Start your binder', 'opens', 90); tap('^Scan$'); tap('^Auto on'); tap('^Card language: English'); tap('^Auto off'); time.sleep(1)
def words(): return [a or d for a, d, c, b in nodes() if a or d]
def count(): return next((int(m[1]) for w in words() for m in [re.match(r'Review (\d+) card', w)] if m), 0)
said = []; end = time.time() + 420; k = 0
while time.time() < end:
    w = words()
    if any('Which one is it' in x for x in w): print('ASKED', [x for x in w if re.search('[0-9]/[0-9]', x)][:9], flush=True); shot('asked'); back(); time.sleep(1)
    for x in w:
        if x not in said and re.search('Scanned|Already|Reading|closer|Point|Review [0-9]', x): said.append(x); print('SAID', x, flush=True)
    k += 1; time.sleep(8)
    if count() and k > 12: break
    if k in (2, 8, 16, 24, 32): shot('live')
time.sleep(3)
if any('Which one is it' in x for x in words()): back()
n = count(); print('SINGLES', n); shot('after'); tap('^Review'); time.sleep(3); shot('review'); names = []
for _ in range(5): names += words(); sh('shell', 'input', 'swipe', '540', '1700', '540', '1000', '400'); time.sleep(1)
names = ' | '.join(dict.fromkeys(names)); print(names[:1500])
for want in (ONLY,):
    ok = want in names; print('OK ' if ok else 'FAIL', 'scanned', want); ok or fails.append(want)
if n != 1: fails.append(f'{n} cards, not 1')
back(); time.sleep(1); tap('^Card language|^Close', 3)
log = sh('logcat', '-d'); open('smoke/log.txt', 'w').write(log); f = [l for l in log.splitlines() if 'CardCamera' in l]; print('\n'.join(f[:3] + f[-25:])); bad = [l for l in log.splitlines() if re.search('FATAL EXCEPTION|ReactNativeJS.*rror', l)]
print('CRASH LINES', len(bad), bad[:5]); print('FAILS', fails); sys.exit(1 if fails or bad else 0)
