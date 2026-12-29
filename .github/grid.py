# Binder grid test: opens as a grid, shows price and condition, remembers the choice, plus the new icon
import re, sys, time
from phone import *
APP = 'app.pokebinder.local'; DB = f'/data/data/{APP}/files/SQLite/pokebinder.db'
def start(): sh('shell', 'am', 'force-stop', APP); time.sleep(1); sh('shell', 'am', 'start', '-n', f'{APP}/.MainActivity'); time.sleep(9)
def sql(q):
    open('/tmp/q.sql', 'w').write(q + '\n'); sh('push', '/tmp/q.sql', '/data/local/tmp/q.sql'); return sh('shell', f'sqlite3 {DB} < /data/local/tmp/q.sql 2>&1').strip()
boot(); sh('logcat', '-c'); start(); see('Start your binder', 'opens', 90)
sh('root'); time.sleep(5); OWN = sh('shell', 'stat', '-c', '%U:%G', DB).strip(); sh('shell', 'am', 'force-stop', APP)
# id, set, name, num, official, serie, printing key, label, condition, grader, grade, price, currency, basis, qty, review, old
S = [('sv03-223', 'Obsidian Flames', 'Charizard ex', '223', 197, 'sv03', 'sv', 'holo', 'Holo', 'NM', '', '', 118.4, 'USD', 'market', 1, 0, 0),
 ('sm1-25', 'Sun and Moon', 'Torracat', '25', 149, 'sm1', 'sm', 'reverse', 'Reverse Holo', 'LP', '', '', 1.1, 'USD', 'manual', 3, 0, 0),
 ('sm1-18', 'Sun and Moon', 'Bounsweet', '18', 149, 'sm1', 'sm', 'reverse', 'Reverse Holo', 'MP', '', '', 1234.5, 'USD', 'market', 1, 0, 0),
 ('base1-4', 'Base Set', 'Charizard', '4', 102, 'base1', 'base', 'holo|||1st-edition', '1st Edition Holo', 'NM', 'PSA', '10', 168000, 'USD', 'manual', 1, 0, 0),
 ('swsh3-136', 'Darkness Ablaze', 'Furret', '136', 189, 'swsh3', 'swsh', 'normal', 'Normal', 'HP', '', '', None, None, None, 12, 0, 0),
 ('sm1-28', 'Sun and Moon', 'Psyduck', '28', 149, 'sm1', 'sm', 'unknown', 'Printing not set', 'NM', '', '', None, None, None, 1, 1, 0),
 ('sm1-30', 'Sun and Moon', 'Poliwag', '30', 149, 'sm1', 'sm', 'normal', 'Normal', 'DMG', '', '', 88.83, 'USD', 'market', 2, 0, 0),
 ('sm1-21', 'Sun and Moon', 'Growlithe', '21', 149, 'sm1', 'sm', 'normal', 'Normal', 'NM', '', '', 77.32, 'USD', 'market', 1, 0, 1)]
S += [(f'sm1-{n}', 'Sun and Moon', f'Card {n}', str(n), 149, 'sm1', 'sm', 'normal', 'Normal', 'NM', '', '', n / 10, 'USD', 'market', 1, 0, 0) for n in range(40, 100)]
q = lambda v: 'NULL' if v is None else str(v) if isinstance(v, (int, float)) else f"'{v}'"
for c in S:
    row = (c[0], 'en') + c[1:15] + (c[16], c[17], '2026-12-28')
    e = sql(f"INSERT INTO items (cardId,lang,setName,name,num,official,setId,serieId,variantKey,variantLabel,condition,grader,grade,price,currency,priceBasis,needsReview,priceMissing,createdAt) VALUES ({','.join(map(q, row))}); INSERT INTO lots (itemId,qty,acquiredAt) VALUES (last_insert_rowid(),{c[15]},'2026-12-28');")
    if e: print('SQL', e)
print('ITEMS', sql('SELECT count(*) FROM items'))
sql('''INSERT OR REPLACE INTO settings VALUES ('settings','{"auto":false}')'''); print('SETTINGS', sql('SELECT value FROM settings'))
sh('shell', f'chown {OWN} {DB}*; restorecon {DB}*')
start(); tap('^Binder$'); time.sleep(5); see('Show as list', 'opens as a grid for someone updating'); shot('grid'); tap('^Sort$'); tap('^Value$'); time.sleep(4); shot('value'); tap('^No price$'); time.sleep(3); see('Furret, 136/189, Normal, Heavily Played, No price, 12 owned', 'unpriced card reads right'); shot('no-price'); tap('^All$'); tap('^Name$'); time.sleep(4); shot('grid-name')
sh('shell', 'input', 'swipe', '540', '1700', '540', '700', '300'); time.sleep(3); shot('scrolled'); sh('shell', 'input', 'swipe', '540', '700', '540', '2200', '200'); sh('shell', 'input', 'swipe', '540', '700', '540', '2200', '200'); time.sleep(1)
tap('^Search$'); b = next((b for a, d, c, b in nodes() if c.endswith('EditText')), None)
if b: sh('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2)); time.sleep(1); type_('torracat'); see('Torracat, 25/149, Reverse Holo, Lightly Played, \\$1.10, 3 owned', 'search works in the grid', 6); shot('search')
else: fails.append('no search box')
tap('^Torracat, 25'); see('^Edit card$', 'tapping opens the card'); shot('card'); tap('^Remove from binder$'); see('^Remove Torracat', 'trash can asks first'); shot('confirm'); tap('^Cancel$'); see('^Edit card$', 'Cancel keeps the card'); sh('shell', 'input', 'keyevent', '4'); time.sleep(1)
tap('Show as list'); time.sleep(2); see('Show as grid', 'list view works'); shot('list'); start(); tap('^Binder$'); see('Show as grid', 'the choice is remembered')
tap('Show as grid'); time.sleep(1); see('Show as list', 'back to grid')
tap('^Sort$'); tap('^Value$'); time.sleep(3)
for name in ['Charizard, 4', 'Bounsweet']: tap(f'^{name}'); time.sleep(3); shot('card-' + name.split(',')[0].lower()); sh('shell', 'input', 'keyevent', '4'); time.sleep(1)
tap('^No price$'); time.sleep(2)
tap('^Psyduck'); time.sleep(3); shot('card-check'); tap('^Add a purchase$'); see('^Paid, each', 'purchase can be added'); sh('shell', 'input', 'keyevent', '4'); time.sleep(1); tap('^Card details$'); see('^Add to binder$', 'details open from the top'); sh('shell', 'input', 'keyevent', '4'); sh('shell', 'input', 'keyevent', '4'); time.sleep(1); tap('^All$'); time.sleep(1)
tap('^Poliwag, '); time.sleep(2); tap('^Remove from binder$'); time.sleep(1); tap('^Remove$'); time.sleep(3)
print('LEFT', sql("SELECT count(*) FROM items WHERE name='Poliwag'"), sql('SELECT count(*) FROM items'))
if sql("SELECT count(*) FROM items WHERE name='Poliwag'") != '0' or sql('SELECT count(*) FROM items') != '67': fails.append('remove did not take out just that card')
sh('shell', f'chown {OWN} {DB}*; restorecon {DB}*')
tap('^Home$'); time.sleep(2); shot('home')
if find('^Trade$', 2): fails.append('Trade is still a tab')
scroll = lambda: sh('shell', 'input', 'swipe', '540', '1500', '540', '900', '300')
if not find('^Trade calculator$', 3): scroll(); time.sleep(1)
tap('^Trade calculator$'); see('^You give$', 'trade calculator opens from Home'); tap('^My binder$'); time.sleep(2); shot('trade-pick'); tap('^Kangaskhan|^Card 99$'); time.sleep(2); see('You give \\$9.90', 'a card can be added'); shot('trade')
sh('shell', 'input', 'keyevent', '4'); time.sleep(1); see('^Update prices$', 'Back returns to Home')
start(); tap('^Trade calculator$'); see('You give \\$9.90', 'the trade is still there after a restart'); tap('^Back$'); see('^Update prices$', 'the arrow returns to Home')
sh('shell', 'input', 'keyevent', '3'); time.sleep(2); shot('home-screen'); sh('shell', 'input', 'swipe', '540', '1900', '540', '500', '300'); time.sleep(3); shot('app-list')
log = sh('logcat', '-d'); open('smoke/log.txt', 'w').write(log)
bad = [l for l in log.splitlines() if re.search(r'FATAL EXCEPTION|ReactNativeJS.*rror', l)]
print('CRASH LINES', len(bad)); print('\n'.join(bad[:30])); print('FAILS', fails); sys.exit(1 if fails or bad else 0)
