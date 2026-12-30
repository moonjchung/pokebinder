# camera feed test, run 5
import os, re, subprocess, sys, time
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
import cv2, numpy as np
def look():
    raw = subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True).stdout; return raw, cv2.imdecode(np.frombuffer(raw, np.uint8), 1)
def keep(raw, x):
    import phone; phone.n += 1; open(f'smoke/{phone.n:02d}-{x}.png', 'wb').write(raw)
mint = lambda im: (np.abs(im.astype(int) - [184, 230, 125]).max(-1) < 14)
def banner(im):
    """The middle of the dark Undo button, when the mint banner is up."""
    h, w = im.shape[:2]; m = mint(im)[:, w // 20:w - w // 20].mean(1) > .5; rows = np.flatnonzero(m)
    return (int(w * .855), int((rows[0] + rows[-1]) / 2)) if len(rows) > 60 else None
def named(im):
    """The round mint check mark at the left of the quiet message."""
    b = find_pill; m = mint(im[b[1]:b[3], b[0]:b[2]]); return 60 < m.sum() < 2500 and banner(im) is None
shot('singles')
end = time.time() + 100
while time.time() < end and count() < 4: time.sleep(1)
b = next((b for a, d, c, b in nodes() if re.match('Scan mode', d)), None); print('ROW', b, 'CARDS', count()); shot('four')
find_pill = (55, b[1] - 205, 150, b[1] - 45); end = time.time() + 100; got = 0
while time.time() < end and got < 2:
    raw, im = look()
    if named(im): got += 1; keep(raw, 'repeat'); time.sleep(3)
print('OK ' if got else 'FAIL', 'already scanned message on screen'); n4 = count(); print('SINGLES COUNT', n4)
if n4 != 4: fails.append(f'singles counted {n4}, not 4')
tap('^Scan mode: Singles'); see('^Scan mode: Bulk', 'switched to Bulk', 10)
end = time.time() + 200; undone = 0
while time.time() < end and undone < 2:
    raw, im = look(); at = banner(im)
    if at:
        sh('shell', 'input', 'tap', *map(str, at)); r2, i2 = look(); gone = banner(i2) is None
        keep(raw, 'banner'); keep(r2, 'after-undo'); undone += gone; print('UNDO at', at, 'banner gone at once:', gone, 'count now', count(), flush=True); time.sleep(4)
print('BULK COUNT', count())
if undone < 2: fails.append('undo not reached')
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
