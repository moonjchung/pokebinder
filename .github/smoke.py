# camera feed test
import subprocess, time, re, os, sys
os.makedirs('smoke', exist_ok=True); n = 0; fails = []
def sh(*a): return subprocess.run(['adb', *a], capture_output=True, text=True, errors='replace').stdout
def shot(x):
    global n; n += 1
    open(f'smoke/{n:02d}-{x}.png', 'wb').write(subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True).stdout)
def nodes():
    sh('shell', 'uiautomator', 'dump', '/sdcard/u.xml'); x = sh('shell', 'cat', '/sdcard/u.xml')
    out = []
    for m in re.finditer(r'<node [^>]*>', x):
        g = lambda k: (re.search(k + r'="([^"]*)"', m[0]) or [0, ''])[1]
        b = list(map(int, re.findall(r'\d+', g('bounds')))); out.append((g('text'), g('content-desc'), g('class'), b))
    return out
def find(p, t=25):
    end = time.time() + t
    while time.time() < end:
        for a, d, c, b in nodes():
            if (re.search(p, a) or re.search(p, d)) and len(b) == 4 and b[3] > b[1]: return b
        time.sleep(1)
    return None
def tap(p, t=25):
    b = find(p, t)
    if not b: fails.append('not found: ' + p); shot('missing'); print('MISSING', p, flush=True); return False
    sh('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2)); time.sleep(1.5); return True
def type_(s): sh('shell', 'input', 'text', s.replace(' ', '%s')); time.sleep(2)
def see(p, what, t=25):
    ok = find(p, t) is not None; print('OK ' if ok else 'FAIL', what, flush=True)
    if not ok: fails.append(what)
sh('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1'); time.sleep(25)
for _ in range(5):
    if not find('^Wait$', 2): break
    tap('^Wait$', 2)
print(sh('install', '-r', 'android/app/build/outputs/apk/release/app-release.apk')); sh('shell', 'pm', 'grant', 'app.pokebinder.local', 'android.permission.CAMERA')
sh('logcat', '-c'); sh('shell', 'monkey', '-p', 'app.pokebinder.local', '1'); see('Start your binder', 'opens', 90)
tap('^Scan$'); time.sleep(6)
end = time.time() + 90
while time.time() < end: shot('live'); time.sleep(1.2)
see('^Review', 'cards were scanned', 5); tap('^Review'); time.sleep(3); shot('review')
names = []
for _ in range(9):
    names += [a for a, d, c, b in nodes() if a]; sh('shell', 'input', 'swipe', '540', '1700', '540', '900', '400'); time.sleep(1)
print('REVIEW', sorted({a for a in names if re.search('[A-Za-z]{4}|/', a)}), flush=True)
print('COUNT', [a for a in names if re.match(r'^[0-9]+ scanned$', a)])
for w in os.environ['EXPECT'].split(','):
    if w not in names: fails.append('not in view on review: ' + w)
log = sh('logcat', '-d'); open('smoke/log.txt', 'w').write(log)
bad = [l for l in log.splitlines() if re.search(r'FATAL EXCEPTION|CardCamera|cardvision|ReactNativeJS.*rror', l)]
print('CRASH LINES', len(bad)); print('\n'.join(bad[:45])); print('FAILS', fails); sys.exit(1 if fails or any('FATAL' in b for b in bad) else 0)
