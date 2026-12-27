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
tap('^Browse$'); see('Delta Reign', 'offline card list loads'); shot('browse')
tap('^Name or number$'); type_('Charizard 223/197'); see('Obsidian Flames', 'search'); sh('shell', 'input', 'keyevent', '111'); shot('search')
tap('^Charizard ex, Obsidian'); see(r'^\$\d', 'live TCGplayer price', 40); see(r'^€\d', 'live Cardmarket price', 10); time.sleep(4); shot('card')
tap('^Add to binder$'); time.sleep(3); shot('add'); tap('^Add to binder$'); time.sleep(3); shot('added')
tap('^Home$'); see(r'^\$\d', 'value on Home'); shot('value')
tap('^Scan$'); time.sleep(1); shot('scan-ask'); tap('^Allow camera$'); tap('(?i)while using the app', 15); time.sleep(12); shot('scan')
tap('^Read card$'); time.sleep(8); shot('scan-read')
sh('shell', 'am', 'force-stop', 'app.pokebinder.local'); sh('shell', 'monkey', '-p', 'app.pokebinder.local', '1')
see(r'^\$\d', 'collection survives a restart', 60); tap('^Settings$'); tap('^Export a CSV$'); time.sleep(4); shot('share')
log = sh('logcat', '-d'); open('smoke/log.txt', 'w').write(log)
bad = [l for l in log.splitlines() if re.search(r'FATAL EXCEPTION|ReactNativeJS.*(Error|error)|E ReactNative', l)]
print('\n'.join([l for l in log.splitlines() if re.search(r'ReactNativeJS|ANR in|Displayed app.poke|isn.t responding', l)][:25]))
print('CRASH LINES', len(bad)); print('\n'.join(bad[:20])); print('FAILS', fails); sys.exit(1 if fails or any('FATAL' in b for b in bad) else 0)
