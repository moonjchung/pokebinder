# Loading page test: first start, prices on start, a big binder, offline, and what each main page looks like
import re, sys, time, json, urllib.request
from phone import *
APP = 'app.pokebinder.local'; DB = f'/data/data/{APP}/files/SQLite/pokebinder.db'
def start(): sh('shell', 'am', 'force-stop', APP); time.sleep(1); sh('shell', 'am', 'start', '-n', f'{APP}/.MainActivity')
def sql(q): return sh('shell', f'sqlite3 {DB} "{q}" 2>&1').strip()
def own(): sh('shell', f'chown {OWN} {DB}*; restorecon {DB}*')
def until_home(limit=40):
    # The page fades by itself; the tab bar is hidden from the screen reader until then
    t = time.time()
    while time.time() - t < limit:
        if any(d == 'Home' for a, d, c, b in nodes()): return time.time() - t
    return None
def frames(name, secs):
    sh('shell', 'screenrecord', '--time-limit', str(secs), '--bit-rate', '8000000', f'/sdcard/{name}.mp4'); sh('pull', f'/sdcard/{name}.mp4', f'smoke/{name}.mp4')
def record_start(name, secs=9):
    import threading
    sh('shell', 'am', 'force-stop', APP); time.sleep(1)
    t = threading.Thread(target=frames, args=(name, secs)); t.start(); time.sleep(1.5); sh('shell', 'am', 'start', '-n', f'{APP}/.MainActivity'); t.join()
boot(); sh('logcat', '-c'); start(); see('Start your binder', 'first start opens', 90); time.sleep(2)
start(); see('Start your binder', 'empty binder opens'); shot('empty')
sh('root'); time.sleep(5); OWN = sh('shell', 'stat', '-c', '%U:%G', DB).strip()
# 60 real cards with no price yet, from one set
sh('shell', 'am', 'force-stop', APP)
vals = ','.join(f"('sm1-{n}','en','normal','Normal','NM','','','Card {n}','Sun and Moon','{n}','149','sm1','sm')" for n in range(1, 61))
cols = [r.split('|')[1] for r in sql('PRAGMA table_info(items)').splitlines()]; print('COLUMNS', cols)
want = ['cardId', 'lang', 'variantKey', 'variantLabel', 'condition', 'grader', 'grade', 'name', 'setName', 'num', 'official', 'setId', 'serieId']
have = [w for w in want if w in cols]; keep = [i for i, w in enumerate(want) if w in cols]
rows = ','.join('(' + ','.join(re.findall(r"'[^']*'", v)[i] for i in keep) + ')' for v in re.findall(r'\([^)]*\)', vals))
print(sql(f"INSERT INTO items ({','.join(have)}) VALUES {rows};")); print(sql("INSERT INTO lots (itemId, qty, acquiredAt) SELECT id, 1, '2026-12-28' FROM items;")); print('ITEMS', sql('SELECT count(*) FROM items; SELECT count(*) FROM lots')); own()
record_start('online'); time.sleep(12); own()
n = sql("SELECT count(*) FROM items WHERE price IS NOT NULL"); print('PRICED', n)
if int(n or 0) < 55: fails.append('prices did not keep updating after the app opened')
see('Most valuable', 'Home shows values'); shot('home')
before = sql('SELECT max(fetchedAt) FROM card_cache'); start(); t = until_home(); print('SECOND START', t); shot('second'); time.sleep(3)
if sql('SELECT max(fetchedAt) FROM card_cache') != before: fails.append('second start fetched again')
own()
# Offline with old prices
sh('shell', 'am', 'force-stop', APP); sql('UPDATE card_cache SET fetchedAt=0'); own(); total = sql('SELECT sum(price) FROM items'); sh('shell', 'cmd', 'connectivity', 'airplane-mode', 'enable'); time.sleep(3)
record_start('offline'); see('Most valuable', 'offline start opens'); shot('offline')
if sql('SELECT sum(price) FROM items') != total: fails.append('offline start changed prices')
own(); sh('shell', 'cmd', 'connectivity', 'airplane-mode', 'disable'); time.sleep(8)
# Skipping
start(); time.sleep(2.2); sh('shell', 'input', 'tap', '540', '1200'); time.sleep(1); shot('skipped'); time.sleep(12)
for tab in ['Binder', 'Browse', 'Scan', 'Trade']: tap(f'^{tab}$'); time.sleep(4); shot(tab.lower())
tap('^Binder$'); time.sleep(1); tap('^Card 1\\b|^Card 10|Card'); time.sleep(3); shot('card'); tap('^Edit card$'); time.sleep(2); shot('sheet')
sh('shell', 'input', 'keyevent', '4'); tap('^Home$'); tap('^Settings$'); see('Update when the app opens: on', 'setting is there'); shot('settings')
log = sh('logcat', '-d'); open('smoke/log.txt', 'w').write(log)
bad = [l for l in log.splitlines() if re.search(r'FATAL EXCEPTION|ReactNativeJS.*rror', l)]
print('CRASH LINES', len(bad)); print('\n'.join(bad[:30])); print('FAILS', fails); sys.exit(1 if fails or bad else 0)
