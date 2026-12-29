# Card swipe test: moving through the binder's order, what must not trigger it, and coming back to the same place
import re, sys, time
from datetime import date, timedelta
from phone import *
APP = 'app.pokebinder.local'; DB = f'/data/data/{APP}/files/SQLite/pokebinder.db'
def sql(q):
    open('/tmp/q.sql', 'w').write(q + '\n'); sh('push', '/tmp/q.sql', '/data/local/tmp/q.sql'); return sh('shell', f'sqlite3 {DB} < /data/local/tmp/q.sql 2>&1').strip()
def own(): sh('shell', f'chown {OWN} {DB}*; restorecon {DB}*')
def stop(): sh('shell', 'am', 'force-stop', APP); time.sleep(1)
def start(): stop(); sh('shell', 'am', 'start', '-n', f'{APP}/.MainActivity'); time.sleep(10)
def back(): sh('shell', 'input', 'keyevent', '4'); time.sleep(2)
def check(ok, what, *info):
    print('OK ' if ok else 'FAIL', what, *info, flush=True)
    if not ok: fails.append(what)
PAD = None
def touch(x1, x2, y, steps=10):
    """One swipe as real touches on the screen, not simulated events, which a busy emulator can thin out."""
    global PAD
    if not PAD:
        info = sh('shell', 'getevent', '-lp'); dev = re.search(r'(/dev/input/event\d+)\n\s+name:\s+"virtio_input_multi_touch_1"', info)[1]; part = info[info.index(dev):]
        PAD = dev, int(re.search(r'ABS_MT_POSITION_X.*?max (\d+)', part)[1]), int(re.search(r'ABS_MT_POSITION_Y.*?max (\d+)', part)[1])
    dev, mx, my = PAD; ev = lambda t, c, v: f'sendevent {dev} {t} {c} {v}'
    out = [ev(3, 47, 0), ev(3, 57, 1), ev(3, 53, int(x1 * mx / 1080)), ev(3, 54, int(y * my / 2400)), ev(3, 58, 1024), ev(0, 0, 0)]
    for i in range(1, steps + 1): out += [ev(3, 53, int((x1 + (x2 - x1) * i / steps) * mx / 1080)), ev(0, 0, 0)]
    return out + [ev(3, 58, 0), ev(3, 57, -1), ev(0, 0, 0)]
def run(lines): open('/tmp/t.sh', 'w').write('\n'.join(lines) + '\n'); sh('push', '/tmp/t.sh', '/data/local/tmp/t.sh'); t = time.time(); r = sh('shell', 'sh /data/local/tmp/t.sh 2>&1'); return time.time() - t, r[:200]
def place():
    m = re.search(r'Card (\d+) of 61', ' | '.join(a or d for a, d, c, b in nodes())); return int(m[1]) if m else 0
def swipe(x1, x2, y=1100, ms=180, wait=1.5): sh('shell', 'input', 'swipe', str(x1), str(y), str(x2), str(y), str(ms)); time.sleep(wait)
def go(x1, x2, y=1100, wait=1.5): run(touch(x1, x2, y)); time.sleep(wait)
nxt = lambda **k: go(850, 250, **k); prv = lambda **k: go(250, 850, **k)
def settle(n, t=9):
    """Waits for the screen to catch up. A swipe that was really lost never gets there."""
    end = time.time() + t
    while time.time() < end:
        if place() == n: return True
    return False
def at(place, name, what):
    ok = find(f'^Card {place} of', 12) and find(f'^{name}$', 8); check(bool(ok), what, '' if ok else ' | '.join(a or d for a, d, c, b in nodes())[:300])
T = date.today(); day = lambda n: (T - timedelta(days=n)).isoformat()
boot(); sh('logcat', '-c'); start(); see('Start your binder', 'opens', 90)
sh('root'); time.sleep(5); OWN = sh('shell', 'stat', '-c', '%U:%G', DB).strip(); stop()
sql("""INSERT OR REPLACE INTO settings VALUES ('settings','{"auto":false}')""")
# Card 1 is the cheapest and Card 60 the dearest, so sorting by value counts down
for n in range(1, 61): sql(f"INSERT INTO items (cardId,lang,setName,name,num,official,setId,serieId,variantKey,variantLabel,condition,price,currency,priceBasis,priceSource,createdAt) VALUES ('sm1-{n}','en','Sun and Moon','Card {n}','{n}',149,'sm1','sm','normal','Normal','NM',{n},'USD','market','tcgplayer','{day(0)}'); INSERT INTO lots (itemId,qty,acquiredAt) VALUES (last_insert_rowid(),1,'{day(0)}');")
sql("INSERT INTO items (cardId,lang,setName,name,num,official,setId,serieId,variantKey,variantLabel,condition,price,currency,priceBasis,createdAt) VALUES ('sm1-58','en','Sun and Moon','Card 58','58',149,'sm1','sm','normal','Normal','LP',0.5,'USD','manual','" + day(0) + "'); INSERT INTO lots (itemId,qty,acquiredAt) VALUES (last_insert_rowid(),1,'" + day(0) + "');")
sql('INSERT INTO price_history VALUES ' + ','.join(f"('sm1-59','en','normal','tcgplayer','{day(n)}',{50 + n % 9},'USD')" for n in range(0, 60)))
print('ITEMS', sql('SELECT count(*) FROM items')); own()
start(); tap('^Binder$'); time.sleep(4); tap('^Value$'); time.sleep(8); tap('^Card 60, '); time.sleep(4); at(1, 'Card 60', 'opens')

N, P = touch(850, 250, 1100), touch(250, 850, 1100)
def frames(what, f, times=1):
    sh('shell', 'dumpsys', 'gfxinfo', APP, 'reset'); f(); time.sleep(3); o = sh('shell', 'dumpsys', 'gfxinfo', APP); print('FRAMES', what, re.findall(r'(Total frames rendered: \d+|(?:50|90)th percentile: \d+ms)', o)[:3], flush=True)
frames('swipe', lambda: run([l for _ in range(6) for l in [*N, 'sleep 1.5', *P, 'sleep 1.5']]))
updown = lambda: [sh('shell', 'input', 'swipe', '540', *y, '500') for y in (('1500', '900'), ('900', '1500')) * 5]
frames('scroll card page', updown)
sh('shell', 'dumpsys', 'gfxinfo', APP, 'reset')
for gap in ('1', '0.4', '0.15'):
    lost = 0
    for _ in range(8): run([*P, f'sleep {gap}', *N]); lost += not settle(2); run([*P]); lost += not settle(1)
    print('LOST bounce', gap, lost, 'of 16', flush=True)
for gap in ('0.8', '0.4', '0.15'):
    a = place(); run([l for _ in range(20) for l in [*N, f'sleep {gap}']]); time.sleep(8); b = place(); run([l for _ in range(b + 1) for l in [*P, 'sleep 0.8']]); time.sleep(6); c = place(); print('LOST run', gap, 20 - (b - a), 'of 20', a, b, c, flush=True)
back(); time.sleep(3); frames('scroll binder', updown); tap('^Home$'); time.sleep(3); frames('scroll home', updown)
