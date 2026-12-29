# Inspect test: open, tilt, zoom, move, pinch, close, from the card page and by holding a card in the grid
import subprocess, threading
import cv2, numpy as np
from phone import *
import re, sys, time
APP = 'app.pokebinder.local'; DB = f'/data/data/{APP}/files/SQLite/pokebinder.db'
def sql(q):
    open('/tmp/q.sql', 'w').write(q + '\n'); sh('push', '/tmp/q.sql', '/data/local/tmp/q.sql'); return sh('shell', f'sqlite3 {DB} < /data/local/tmp/q.sql 2>&1').strip()
def start(): sh('shell', 'am', 'force-stop', APP); time.sleep(1); sh('shell', 'am', 'start', '-n', f'{APP}/.MainActivity'); time.sleep(9)
def key(k): sh('shell', 'input', 'keyevent', k); time.sleep(1.5)
def grab(): return cv2.imdecode(np.frombuffer(subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True).stdout, np.uint8), 1).astype(int)
def diff(a, b): return float(np.abs(a[300:2100] - b[300:2100]).mean())
def check(ok, what, *info):
    print('OK ' if ok else 'FAIL', what, *info, flush=True)
    if not ok: fails.append(what)
def held(x1, y1, x2, y2, name):
    """Drags and takes the picture while the finger is still down."""
    sh('shell', 'input', 'motionevent', 'DOWN', str(x1), str(y1))
    for i in range(1, 9): sh('shell', 'input', 'motionevent', 'MOVE', str(x1 + (x2 - x1) * i // 8), str(y1 + (y2 - y1) * i // 8))
    time.sleep(.6); shot(name); g = grab(); sh('shell', 'input', 'motionevent', 'UP', str(x2), str(y2)); time.sleep(2); return g
def pinch(a0, b0, a1, b1, steps=24):
    """Two real touches on the emulator's screen, moving at the speed of fingers."""
    info = sh('shell', 'getevent', '-lp'); dev = re.search(r'(/dev/input/event\d+)\n\s+name:\s+"virtio_input_multi_touch_1"', info)[1]
    part = info[info.index(dev):]; mx = int(re.search(r'ABS_MT_POSITION_X.*?max (\d+)', part)[1]); my = int(re.search(r'ABS_MT_POSITION_Y.*?max (\d+)', part)[1])
    out = []; ev = lambda t, c, v: out.append(f'sendevent {dev} {t} {c} {v}')
    def put(slot, p): ev(3, 47, slot); ev(3, 53, int(p[0] * mx / 1080)); ev(3, 54, int(p[1] * my / 2400))
    for slot, p in ((0, a0), (1, b0)): ev(3, 47, slot); ev(3, 57, slot + 1); put(slot, p); ev(3, 58, 1024)
    ev(0, 0, 0)
    for i in range(1, steps + 1):
        for slot, p, q in ((0, a0, a1), (1, b0, b1)): put(slot, (p[0] + (q[0] - p[0]) * i / steps, p[1] + (q[1] - p[1]) * i / steps))
        ev(0, 0, 0)
    for slot in (0, 1): ev(3, 47, slot); ev(3, 58, 0); ev(3, 57, -1)
    ev(0, 0, 0); open('/tmp/p.sh', 'w').write('\n'.join(out) + '\n'); sh('push', '/tmp/p.sh', '/data/local/tmp/p.sh'); t = time.time(); r = sh('shell', 'sh /data/local/tmp/p.sh 2>&1'); print('PINCH', dev, mx, my, round(time.time() - t, 2), r[:200], flush=True); time.sleep(2)
def twice(x, y): sh('shell', f'input tap {x} {y} & sleep 0.09; input tap {x} {y}; wait'); time.sleep(2)
boot(); sh('logcat', '-c'); start(); see('Start your binder', 'opens', 90)
sh('root'); time.sleep(5); OWN = sh('shell', 'stat', '-c', '%U:%G', DB).strip(); sh('shell', 'am', 'force-stop', APP)
S = [('sm1-18', 'Sun and Moon', 'Bounsweet', '18', 149, 'sm1', 'sm', 'normal', 'Normal'), ('sm1-25', 'Sun and Moon', 'Torracat', '25', 149, 'sm1', 'sm', 'reverse', 'Reverse Holo'), ('sv03-223', 'Obsidian Flames', 'Charizard ex', '223', 197, 'sv03', 'sv', 'holo', 'Holo')]
for c in S: sql(f"INSERT INTO items (cardId,lang,setName,name,num,official,setId,serieId,variantKey,variantLabel,condition,price,currency,priceBasis,createdAt) VALUES ('{c[0]}','en',{','.join(repr(x) for x in c[1:])},'NM',1.5,'USD','market','2026-12-28'); INSERT INTO lots (itemId,qty,acquiredAt) VALUES (last_insert_rowid(),1,'2026-12-28');")
sql("""INSERT OR REPLACE INTO settings VALUES ('settings','{"auto":false}')"""); sh('shell', f'chown {OWN} {DB}*; restorecon {DB}*'); print('ITEMS', sql('SELECT count(*) FROM items'))
start()
for name in ['Charizard ex', 'Torracat', 'Bounsweet']:
    tap('^Binder$'); time.sleep(3); tap(f'^{name}, '); time.sleep(3); tap(f'^Inspect {name}$'); time.sleep(4)
    see('^Drag to tilt', f'{name} opens from its page'); flat = grab(); s = name.split()[0].lower(); shot(s + '-flat')
    left = held(740, 1200, 300, 1200, s + '-left'); right = held(340, 1000, 780, 1350, s + '-right')
    check(diff(left, flat) > 4 and diff(right, left) > 4, 'tilts both ways', round(diff(left, flat), 1), round(diff(right, left), 1)); time.sleep(2); check(diff(grab(), flat) < 1.5, 'springs back flat', round(diff(grab(), flat), 2))
    if name == 'Torracat':
        twice(540, 900); see('^Drag to move', 'double-tap zooms in'); z = grab(); shot('zoomed'); sh('shell', 'input', 'swipe', '700', '1500', '400', '1000', '400'); time.sleep(2); m = grab(); shot('moved'); check(diff(m, z) > 6, 'drag moves around when zoomed', round(diff(m, z), 1))
        twice(540, 1200); see('^Drag to tilt', 'double-tap goes back'); check(diff(grab(), flat) < 1.5, 'back to the whole card', round(diff(grab(), flat), 2))
        tap('^Zoom in$'); see('^Drag to move', 'zoom button works'); tap('^Show the whole card$'); see('^Drag to tilt', 'and back')
        before = grab(); pinch((480, 1150), (600, 1250), (250, 800), (830, 1600)); shot('pinched'); see('^Drag to move', 'pinch zooms in'); check(diff(grab(), before) > 6, 'pinch makes the card bigger')
        pinch((250, 800), (830, 1600), (500, 1150), (580, 1250)); see('^Drag to tilt', 'pinching in goes back to the whole card'); check(diff(grab(), before) < 1.5, 'and lands flat', round(diff(grab(), before), 2))
        pinch((480, 1150), (600, 1250), (250, 800), (830, 1600))
        key('4'); time.sleep(1); see('^Edit card$', 'Back closes it from a zoom')
    else: tap('^Close$'); see('^Edit card$', 'the X closes it')
    key('4')
tap('^Binder$'); time.sleep(2); b = find('^Torracat, '); x, y = str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2); sh('shell', 'input', 'swipe', x, y, x, y, '900'); time.sleep(3); see('^Drag to tilt', 'holding a card in the grid opens it'); shot('held')
sh('shell', 'input', 'tap', '540', '330'); time.sleep(2); see('^Search your cards$', 'tapping beside the card closes it')
tap('^Torracat, '); see('^Edit card$', 'a normal tap still opens the page'); key('4')
def film():
    sh('shell', 'screenrecord', '--time-limit', '9', '--bit-rate', '12000000', '/sdcard/i.mp4'); sh('pull', '/sdcard/i.mp4', 'smoke/inspect.mp4')
tap('^Charizard ex, '); time.sleep(3); t = threading.Thread(target=film); t.start(); time.sleep(1.5); tap('^Inspect Charizard ex$'); time.sleep(1); sh('shell', 'input', 'swipe', '300', '1200', '800', '1200', '900'); t.join()
log = sh('logcat', '-d'); open('smoke/log.txt', 'w').write(log)
bad = [l for l in log.splitlines() if re.search(r'FATAL EXCEPTION|ReactNativeJS.*rror|worklet.*rror', l, re.I)]
print('CRASH LINES', len(bad)); print('\n'.join(bad[:30])); print('FAILS', fails); sys.exit(1 if fails or bad else 0)
