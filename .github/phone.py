# Drives the emulator. Shared by the test scripts here.
import subprocess, time, re, os, sys
os.makedirs('smoke', exist_ok=True); n = 0; fails = []
def sh(*a): return subprocess.run(['adb', *a], capture_output=True, text=True, errors='replace').stdout
def shot(x):
    global n; n += 1
    open(f'smoke/{n:02d}-{x}.png', 'wb').write(subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True).stdout)
def nodes():
    sh('shell', 'rm -f /sdcard/u.xml; uiautomator dump /sdcard/u.xml');  # an old one would be read again when this fails
    x = sh('shell', 'cat', '/sdcard/u.xml')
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
def boot():
    sh('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1'); time.sleep(25)
    for _ in range(5):
        if not find('^Wait$', 2): break
        tap('^Wait$', 2)
    print(sh('install', '-r', 'android/app/build/outputs/apk/release/app-release.apk')); sh('shell', 'pm', 'grant', 'app.pokebinder.local', 'android.permission.CAMERA')
