# Price graph test: every state of the graph, reading it by touch, and what opening the app records
import math, re, sys, time
from datetime import date, timedelta
from phone import *
APP = 'app.pokebinder.local'; DB = f'/data/data/{APP}/files/SQLite/pokebinder.db'
def sql(q):
    open('/tmp/q.sql', 'w').write(q + '\n'); sh('push', '/tmp/q.sql', '/data/local/tmp/q.sql'); return sh('shell', f'sqlite3 {DB} < /data/local/tmp/q.sql 2>&1').strip()
def own(): sh('shell', f'chown {OWN} {DB}*; restorecon {DB}*')
def stop(): sh('shell', 'am', 'force-stop', APP); time.sleep(1)
def start(): stop(); sh('shell', 'am', 'start', '-n', f'{APP}/.MainActivity'); time.sleep(10)
def back(): sh('shell', 'input', 'keyevent', '4'); time.sleep(1.5)
def check(ok, what, *info):
    print('OK ' if ok else 'FAIL', what, *info, flush=True)
    if not ok: fails.append(what)
def words(): return ' | '.join(a or d for a, d, c, b in nodes())
def drag(x1, y1, x2, y2, name):
    """Drags, then reads the screen while the finger is still down."""
    sh('shell', 'input', 'motionevent', 'DOWN', str(x1), str(y1))
    for i in range(1, 9): sh('shell', 'input', 'motionevent', 'MOVE', str(x1 + (x2 - x1) * i // 8), str(y1 + (y2 - y1) * i // 8))
    time.sleep(.6); shot(name); w = words(); sh('shell', 'input', 'motionevent', 'UP', str(x2), str(y2)); time.sleep(1); return w
T = date.today(); day = lambda n: (T - timedelta(days=n)).isoformat()
boot(); sh('logcat', '-c'); start(); see('Start your binder', 'opens', 90)
sh('root'); time.sleep(5); OWN = sh('shell', 'stat', '-c', '%U:%G', DB).strip(); stop()
sql("""INSERT OR REPLACE INTO settings VALUES ('settings','{"auto":false}')""")
# id, name, num, key, label, condition, grader, grade, price, basis, cost
S = [('sm1-18', 'Bounsweet', '18', 'normal', 'Normal', 'NM', '', '', 5.64, 'market', 4.5), ('sm1-25', 'Torracat', '25', 'reverse', 'Reverse Holo', 'LP', '', '', 1.1, 'market', None),
 ('sm1-28', 'Psyduck', '28', 'holo', 'Holo', 'NM', 'PSA', '9', 30, 'manual', 12), ('sm1-30', 'Poliwag', '30', 'normal', 'Normal', 'NM', '', '', 3, 'manual', 90),
 ('sm1-21', 'Growlithe', '21', 'normal', 'Normal', 'NM', 'PSA', '10', None, None, None), ('sm1-40', 'Unpriced', '40', 'other', 'Other', 'NM', '', '', None, None, None)]
q = lambda v: 'NULL' if v is None else str(v) if isinstance(v, (int, float)) else f"'{v}'"
for c in S:
    e = sql(f"INSERT INTO items (cardId,lang,setName,name,num,official,setId,serieId,variantKey,variantLabel,condition,grader,grade,price,currency,priceBasis,priceSource,createdAt) VALUES ({q(c[0])},'en','Sun and Moon',{q(c[1])},{q(c[2])},149,'sm1','sm',{','.join(map(q, c[3:8]))},{q(c[8])},{q('USD' if c[8] else None)},{q(c[9])},{q('tcgplayer' if c[9] == 'market' else c[9])},'{day(0)}'); INSERT INTO lots (itemId,qty,unitCost,currency,acquiredAt) VALUES (last_insert_rowid(),1,{q(c[10])},{q('USD' if c[10] else None)},'{day(0)}');")
    if e: print('SQL', e)
hist = lambda card, key, rows: sql('INSERT INTO price_history VALUES ' + ','.join(f"('{card}','en','{key}','tcgplayer','{day(n)}',{v},'USD')" for n, v in rows))
wave = lambda n: 5.64 if n == 0 else round(3.9 + 1.74 * ((400 - n) / 400) ** 1.3 + .3 * math.sin(n / 17) * n / 400 + .1 * math.sin(n / 4), 2)
hist('sm1-18', 'normal', [(n, wave(n)) for n in range(0, 401)]); hist('sm1-25', 'reverse', [(0, 1.1)]); hist('sm1-30', 'normal', [(12, 2.5), (11, 2.6), (3, 2.2), (0, 2.1)])
found = lambda card, key, cond, gr, g, src, v, n: sql(f"INSERT INTO checks (cardId,lang,variantKey,condition,grader,grade,source,amount,currency,checkedAt,used) VALUES ('{card}','en','{key}','{cond}','{gr}','{g}','{src}',{v},'USD','{day(n)}T17:00:00.000Z',1)")
print(found('sm1-18', 'normal', 'NM', '', '', 'ebay', 5.1, 58), found('sm1-18', 'normal', 'NM', '', '', 'tcgplayer', 5.5, 12), found('sm1-18', 'normal', 'LP', '', '', 'ebay', 1.0, 20), found('sm1-28', 'holo', 'NM', 'PSA', '9', 'ebay', 24, 40), found('sm1-28', 'holo', 'NM', 'PSA', '9', 'ebay', 30, 5))
own(); print('ITEMS', sql('SELECT count(*) FROM items; SELECT count(*) FROM price_history; SELECT count(*) FROM checks')); own()
def page(name):
    start(); tap('^Binder$'); time.sleep(3); tap(f'^{name}, '); time.sleep(3); sh('shell', 'input', 'swipe', '540', '1700', '540', '1000', '600'); time.sleep(2)
page('Bounsweet'); g = find('^Price graph'); shot('full'); see(r'^Up \$', 'says how it moved'); see('^TCGplayer market$', 'market key'); see('^Prices you found$', 'dots key'); see(r'^You paid \$4.50$', 'cost key')
since = lambda: re.search(r'since ([A-Z]\w+ \d+, \d{4})', words()); a = since()
for r in ['1M', '6M', '1Y', 'all prices']: tap(f'^Show {r}$'); shot('range-' + r.split()[0]); s = since(); check(s and s[1] != a[1], f'{r} changes the start', s and s[1]); a = s
g = find('^Price graph'); y = (g[1] + g[3]) // 2
w1 = drag(250, y, 500, y, 'drag'); w2 = drag(250, y, 800, y, 'drag-far'); d = lambda w: re.search(r'Price history \| (\$[\d.]+) \| (\w+ \d+, \d{4})', w); print('READ', d(w1) and d(w1)[0], d(w2) and d(w2)[0])
check(d(w1) and d(w2) and d(w1)[2] != d(w2)[2], 'dragging reads different days'); see(r'^Up \$', 'letting go returns to the change')
sh('shell', 'input', 'tap', '400', str(y)); time.sleep(1.5); check(d(words()), 'a tap reads a day'); sh('shell', 'input', 'tap', '400', str(y)); time.sleep(1.5); check(not d(words()), 'a second tap clears it')
sh('shell', 'input', 'swipe', '540', str(y), '540', str(y + 500), '500'); time.sleep(2); n = find('^Price graph'); check(n and n[1] - g[1] > 150, 'the page still scrolls from the graph', n and n[1] - g[1])
page('Torracat'); see('^Tracking since', 'first day'); shot('first-day')
page('Poliwag'); see(r'^Down \$0.40 \(16%\)', 'a fall is shown for a typed price'); see('^You paid \\$90.00, above this graph$', 'a far-off cost stays off the line'); check(not find('^Show 1M$', 2), 'no ranges on a short history'); shot('short')
page('Psyduck'); see(r'^Up \$6.00 \(25%\)', 'graded card uses found prices'); check(not find('market$', 2), 'no market key on a graded card'); check(not find('^Show 1M$', 2), 'no range that holds a single price'); shot('graded')
page('Growlithe'); see('^No prices saved yet$', 'graded with nothing'); shot('graded-empty')
page('Unpriced'); see('^No market price has been saved', 'raw with nothing'); shot('raw-empty')
# What opening the app records, with real prices
stop(); sql("DELETE FROM price_history; UPDATE items SET price=1.23, priceBasis='manual', priceSource='manual' WHERE name='Bounsweet'; UPDATE settings SET value='{\"auto\":true}' WHERE key='settings'"); own(); start(); time.sleep(12)
H = "SELECT count(*) FROM price_history WHERE cardId='sm1-18' AND variantKey='normal' AND day='" + day(0) + "'"
check(sql(H) != '0', 'a typed card gets a market point on opening', sql(H)); check(sql("SELECT price FROM items WHERE name='Bounsweet'") == '1.23', 'and keeps its typed price'); own()
real = sql("SELECT price FROM items WHERE name='Torracat'"); was = sql('SELECT max(fetchedAt) FROM card_cache'); stop()
sql("UPDATE items SET price=0.01, priceCheckedAt='2026-01-01T00:00:00.000Z' WHERE name='Torracat'; INSERT OR REPLACE INTO settings VALUES ('updating','1')"); own(); start(); time.sleep(3)
check(sql("SELECT price FROM items WHERE name='Torracat'") == real and real != '0.01', 'an update that was cut off is finished', real); check(sql('SELECT max(fetchedAt) FROM card_cache') == was, 'without asking the price service again'); own()
stop(); sql('UPDATE card_cache SET fetchedAt = fetchedAt - 86400000'); own(); start(); time.sleep(10); check(int(sql('SELECT min(fetchedAt) FROM card_cache') or 0) >= int(was) - 60000, 'a new day checks again'); own()
log = sh('logcat', '-d'); open('smoke/log.txt', 'w').write(log)
bad = [l for l in log.splitlines() if re.search(r'FATAL EXCEPTION|ReactNativeJS.*rror|worklet.*rror', l, re.I)]
print('CRASH LINES', len(bad)); print('\n'.join(bad[:30])); print('FAILS', fails); sys.exit(1 if fails or bad else 0)
