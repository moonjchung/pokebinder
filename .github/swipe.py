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
start(); tap('^Binder$'); time.sleep(3); tap('^Sort$'); tap('^Value$'); time.sleep(8); tap('^Card 60, '); time.sleep(3); at(1, 'Card 60', 'opens with its place'); shot('first')
prv(); at(1, 'Card 60', 'the first card holds'); nxt(); at(2, 'Card 59', 'swiping left goes to the next card'); shot('second'); prv(); at(1, 'Card 60', 'swiping right goes back')
N, P = touch(850, 250, 1100), touch(250, 850, 1100)
print('SWIPE TAKES', run(P)); time.sleep(1); at(1, 'Card 60', 'still on the first card')
for gap in ('1', '0.4', '0.15'):
    lost = 0
    for _ in range(8): run([*P, f'sleep {gap}', *N]); lost += not settle(2); run([*P]); lost += not settle(1)
    check(lost == 0, f'bouncing off the first card, then on, {gap}s apart', lost)
swipe(700, 560, ms=700); at(1, 'Card 60', 'a short drag springs back')
sh('shell', 'input', 'motionevent', 'DOWN', '850', '1100'); [sh('shell', 'input', 'motionevent', 'MOVE', str(850 - 50 * k), '1100') for k in range(1, 10)]; shot('halfway'); sh('shell', 'input', 'motionevent', 'UP', '400', '1100'); time.sleep(2); at(2, 'Card 59', 'dragging part way moves on')
sh('shell', 'input', 'swipe', '540', '1700', '540', '1000', '600'); time.sleep(2); g = find('^Price graph'); check(g, 'the page scrolls up and down after a swipe'); y = (g[1] + g[3]) // 2; swipe(800, 250, y, 400); swipe(800, 250, y, 90); at(2, 'Card 59', 'dragging the graph keeps the card'); shot('graph')
sh('shell', 'input', 'swipe', '540', '1500', '540', '1000', '600'); time.sleep(3); b = find('^Purchases$'); nxt(y=(b[1] + b[3]) // 2); at(3, 'Card 58', 'swiping below the graph changes the card'); g = find('^Tracking since|^No prices saved', 5)
if g: nxt(y=(g[1] + g[3]) // 2); at(4, 'Card 57', 'an empty graph can be swiped'); prv(); at(3, 'Card 58', 'and back')
# Taps must still land after the row has moved, even with a shaky finger
tap('^Enter your own price$'); see('^Value of one card', 'buttons work after swiping'); back()
b = find('^Inspect Card 58$'); x, yy = (b[0] + b[2]) // 2, (b[1] + b[3]) // 2; sh('shell', 'input', 'swipe', str(x), str(yy), str(x + 8), str(yy + 6), '120'); time.sleep(3); see('^Drag to tilt', 'a shaky tap opens inspect'); shot('inspect'); nxt(); see('^Drag to tilt', 'swiping in inspect only tilts'); tap('^Close$'); at(3, 'Card 58', 'and the card is the same after')
# A new price must not move the card while swiping
tap('^Enter your own price$'); b = next(b for a, d, c, b in nodes() if c.endswith('EditText')); sh('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2)); time.sleep(1); type_('0.25'); tap('^Save price$'); time.sleep(2); at(3, 'Card 58', 'a new price keeps its place'); nxt(); at(4, 'Card 57', 'and the order holds')
tap('^Card details$'); time.sleep(3); back(); at(4, 'Card 57', 'details and back keeps the place')
tap('^Remove from binder$'); tap('^Cancel$'); at(4, 'Card 57', 'Cancel keeps the card')
run([l for _ in range(6) for l in [*N, 'sleep 0.12']]); settle(10)
time.sleep(3); w = ' | '.join(a or d for a, d, c, b in nodes()); m = re.search(r'Card (\d+) \| Card (\d+) of 61', w) or re.search(r'Card (\d+).*?Card (\d+) of 61', w); print('FAST', m and m.groups())
check(m and int(m[2]) >= 9 and int(m[1]) == 61 - int(m[2]), 'fast swipes keep the title and place together', m and m.groups()); p = int(m[2]) if m else 10; see(f'^Inspect Card {61 - p}$', 'and show that card'); shot('fast')
def count(moves, move, wait):
    run([l for _ in range(moves) for l in [*move, f'sleep {wait}']]); time.sleep(8); return place()
e = count(50 - p, N, .5); check(e >= 49, 'swipes register going forward', e); f = count(e - 20, P, .15); check(f <= e - 29, 'and going back quickly', f)
while f < 34: nxt(wait=.9); f += 1
time.sleep(1); at(34, 'Card 27', 'far down the binder'); back(); time.sleep(2); see('^Card 27, ', 'the binder comes back to that card', 6); shot('returned'); tap('^Card 27, '); at(33, 'Card 27', 'the repriced card has moved in the new order'); back(); time.sleep(1); see('^Card 27, ', 'and stays put', 6)
# Search decides what is swiped through
tap('^Search$'); time.sleep(1); b = next((b for a, d, c, b in nodes() if c.endswith('EditText')), None); check(b, 'search opens from the header')
if b:
    sh('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2)); time.sleep(1); type_('card 58'); time.sleep(2); sh('shell', 'input', 'keyevent', '111'); time.sleep(1); tap('^Card 58, .*Lightly Played'); time.sleep(2); see('^Card \\d of 2$', 'only the matching cards'); shot('search')
    # Changing the played copy to Near Mint combines the two
    tap('^Edit card$'); time.sleep(2); tap('^NM$|^Near Mint$'); tap('^Save$'); time.sleep(4); shot('combined'); see('^2 copies$', 'combining opens the joined card'); check(not find('^Card \\d of', 2), 'with one card left there is nothing to count')
    tap('^Remove from binder$'); tap('^Remove$'); time.sleep(3); see('^Nothing here$', 'removing goes back to the binder'); own()
    check(sql("SELECT count(*) FROM items WHERE name='Card 58'") == '0' and sql('SELECT count(*) FROM items') == '59', 'only that card was removed'); own()
start(); tap('^Binder$'); time.sleep(2); tap('^Show as list$'); time.sleep(3); tap('^Card 60, '); time.sleep(2); see('^Card \\d+ of 59$', 'works from the list'); 
for _ in range(20): nxt(wait=.8)
w = ' | '.join(a or d for a, d, c, b in nodes()); name = re.search(r'Inspect (Card \d+)', w); back(); time.sleep(2); see(f'^{name[1]}, ' if name else 'x', 'the list comes back to the card too', 6); shot('list')
log = sh('logcat', '-d'); open('smoke/log.txt', 'w').write(log)
bad = [l for l in log.splitlines() if re.search(r'FATAL EXCEPTION|ReactNativeJS.*rror|worklet.*rror', l, re.I)]
print('CRASH LINES', len(bad)); print('\n'.join(bad[:30])); print('FAILS', fails); sys.exit(1 if fails or bad else 0)
