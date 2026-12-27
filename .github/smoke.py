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
sh('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1'); time.sleep(30)
for _ in range(5):
    if not find('^Wait$', 2): break
    tap('^Wait$', 2)
sh('logcat', '-c')
print(sh('install', '-r', 'android/app/build/outputs/apk/release/app-release.apk'))
sh('shell', 'monkey', '-p', 'app.pokebinder.local', '1')
T0 = time.time()
for i in range(6):
    time.sleep(8); shot('start'); print(round(time.time() - T0), 'focus', sh('shell', 'dumpsys', 'window', 'displays').split('mCurrentFocus')[-1][:90].strip(), '| dump', sh('shell', 'uiautomator', 'dump', '/sdcard/u.xml').strip()[:120], flush=True)
    if find('Start your binder', 1): print('home after', round(time.time() - T0)); break
see('Start your binder', 'opens with its databases', 60); shot('home')
def money(p):
    r = sum(1 for a, d, c, b in nodes() if re.match(r'^[$€]\\d', a)); print('prices on screen', r, flush=True)
def look(q, name):
    tap('^Browse$'); tap('^Name or number$'); sh('shell', 'input', 'keycombination', '113', '29'); sh('shell', 'input', 'keyevent', '67'); type_(q); sh('shell', 'input', 'keyevent', '111')
    tap(name); time.sleep(5)
for q, name, x in [('Bounsweet 18/149', '^Bounsweet, Sun', 'bounsweet'), ('Torracat 25/149', '^Torracat, Sun', 'torracat')]:
    look(q, name); see('^Reverse Holo$', x + ' offers reverse holo', 30); money(x); shot(x)
tap('^Add to binder$'); see('^Reverse Holo$', 'add sheet offers reverse holo'); tap('^Other$'); shot('add-other'); tap('^Reverse Holo$'); shot('add-reverse')
b = [n for n in nodes() if n[1] == 'Add to binder' or n[0] == 'Add to binder'][-1][3]; sh('shell', 'input', 'tap', str((b[0]+b[2])//2), str((b[1]+b[3])//2)); time.sleep(3)
tap('^Home$'); see(r'^\$\d', 'value on Home'); shot('value')
tap('^Scan$'); tap('^Allow camera$'); tap('(?i)while using the app', 15); time.sleep(8); shot('scan')
for q, name in [('Bounsweet 18/149', '^Bounsweet, Sun'), ('Pikachu 173/165', '^Pikachu, 151')]:
    tap('^By name$'); tap('^Name or number$', 8); type_(q); b = find(name)
    sh('shell', 'input', 'tap', str((b[0]+b[2])//2), str((b[1]+b[3])//2))
    for k in range(4): shot('cue')
    see('^Review', 'queued'); time.sleep(3)
tap('^Review'); see('^Reverse Holo$', 'review offers reverse holo'); time.sleep(2); shot('review')
sh('shell', 'input', 'keyevent', '4'); time.sleep(1)
sh('shell', 'am', 'force-stop', 'app.pokebinder.local'); sh('shell', 'monkey', '-p', 'app.pokebinder.local', '1')
see(r'^\$\d', 'collection survives a restart', 60); shot('restart')
print(sh('shell', 'dumpsys', 'package', 'app.pokebinder.local').split('requested permissions:')[-1].split('install permissions:')[0])
log = sh('logcat', '-d'); open('smoke/log.txt', 'w').write(log)
bad = [l for l in log.splitlines() if re.search(r'FATAL EXCEPTION|ReactNativeJS.*(Error|error)|E ReactNative', l)]
print('\n'.join([l for l in log.splitlines() if re.search(r'ReactNativeJS|ExpoAudio|AudioTrack|ANR in|Displayed app.poke|isn.t responding', l)][:25]))
print('CRASH LINES', len(bad)); print('\n'.join(bad[:20])); print('FAILS', fails); sys.exit(1 if fails or any('FATAL' in b for b in bad) else 0)
