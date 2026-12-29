# camera feed test, run 4
import os, re, sys, time
from phone import *
boot()
sh('logcat', '-c'); sh('shell', 'monkey', '-p', 'app.pokebinder.local', '1'); see('Start your binder', 'opens', 90)
tap('^Scan$'); time.sleep(6)
def watch(p, what, secs):
    """The page keeps changing, so this looks at its words over and over."""
    end = time.time() + secs
    while time.time() < end:
        for a, d, c, b in nodes():
            m = re.search(p, a) or re.search(p, d)
            if m: print('OK ', what, a or d, flush=True); return b
    print('FAIL', what, flush=True); fails.append(what); return None
def count(): return next((int(m[1]) for a, d, c, b in nodes() for m in [re.match(r'Review (\d+) card', a or d)] if m), 0)
shot('singles')
end = time.time() + 100
while time.time() < end and count() < 4: time.sleep(1)
print('CARDS', count()); shot('four')
if watch('^Already scanned', 'a card seen again is only named', 100): shot('repeat')
time.sleep(40); n4 = count(); print('SINGLES COUNT', n4)
if n4 != 4: fails.append(f'singles counted {n4}, not 4')
tap('^Scan mode: Singles'); shot('bulk'); see('^Scan mode: Bulk', 'switched to Bulk', 10)
b = watch('^Undo ', 'Undo is offered', 110); before = count()
if b: shot('banner')
end = time.time() + 100; undone = False
while time.time() < end and not undone:
    for a, d, c, b in nodes():
        if d.startswith('Undo '):
            was = count(); sh('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2)); shot('undone'); now = count(); print('UNDO', was, now, flush=True); undone = now == was - 1; break
print('BULK COUNT', count()); 
if count() <= 4 and not undone: fails.append('bulk did not count copies')
tap('^Card language'); shot('japanese'); tap('^Card language')
tap('^Review'); time.sleep(3); shot('review'); tap('^Add another version of', 10); shot('version')
names = []
for _ in range(12):
    names += [a for a, d, c, b in nodes() if a]; sh('shell', 'input', 'swipe', '540', '1700', '540', '900', '400'); time.sleep(1)
print('REVIEW', sorted({a for a in names if re.search('[A-Za-z]{4}|/', a)}), flush=True)
print('COUNT', [a for a in names if re.match(r'^[0-9]+ scanned$', a)])
for w in os.environ['EXPECT'].split(','):
    if w not in names: fails.append('not in view on review: ' + w)
log = sh('logcat', '-d'); open('smoke/log.txt', 'w').write(log)
bad = [l for l in log.splitlines() if re.search(r'FATAL EXCEPTION|CardCamera|cardvision|ReactNativeJS.*rror', l)]
print('CRASH LINES', len(bad)); print('\n'.join(bad[:45])); print('FAILS', fails); sys.exit(1 if fails or any('FATAL' in b for b in bad) else 0)
