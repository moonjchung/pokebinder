# A tour of every screen with real cards, and updating from the last release with a collection in place
import json, re, sys, time
from datetime import date, timedelta
from phone import *
import fake_just
APP = 'app.pokebinder.local'; DB = f'/data/data/{APP}/files/SQLite/pokebinder.db'; NEW = 'android/app/build/outputs/apk/release/app-release.apk'
def sql(q):
    open('/tmp/q.sql', 'w').write(q + '\n'); sh('push', '/tmp/q.sql', '/data/local/tmp/q.sql'); return sh('shell', f'sqlite3 {DB} < /data/local/tmp/q.sql 2>&1').strip()
def own(): sh('shell', f'chown {OWN} {DB}*; restorecon {DB}*')
def stop(): sh('shell', 'am', 'force-stop', APP); time.sleep(1)
def start(): stop(); sh('shell', 'am', 'force-stop', 'com.android.chrome'); sh('shell', 'am', 'start', '-n', f'{APP}/.MainActivity'); time.sleep(11)
def back(): sh('shell', 'input', 'keyevent', '4'); time.sleep(1.5)
def up(): sh('shell', 'input', 'swipe', '540', '1700', '540', '700', '500'); time.sleep(2)
def check(ok, what, *info):
    print('OK ' if ok else 'FAIL', what, *info, flush=True)
    if not ok: fails.append(what)
def edit(): return next((b for a, d, c, b in nodes() if c.endswith('EditText')), None)
def names(): return [d.split(',')[0] for a, d, c, b in nodes() if ' owned' in d]
def down(): sh('shell', 'input', 'swipe', '540', '900', '540', '1300', '500'); time.sleep(2)
def seek(p):
    for _ in range(5):
        b = find(p, 2)
        if b and b[3] < 1950: return
        sh('shell', 'input', 'swipe', '540', '1500', '540', '1000', '500'); time.sleep(1.5)
def dock_checks():
    """The row of buttons at the bottom of the Binder"""
    down(); words = lambda: [d or a for a, d, c, b in nodes()]
    tap('^Sort$'); w = words(); check('Newest' in w and 'Set' in w and 'Search' not in w, 'sort choices slide out over the other buttons', w[-12:]); shot('binder-sort'); tap('^Value$'); time.sleep(3); see('^Search$', 'picking one closes the row'); check(names()[:2] == ['Charizard', 'Charizard ex'], 'sorted by value', names()[:3]); tap('^Sort$'); tap('^Newest$'); time.sleep(2)
    tap('^Sort$'); time.sleep(11); see('^Search$', 'choices left open close by themselves')
    tap('^Filter: All'); bs = [b for a, d, c, b in nodes() if d in ('All', 'To check', 'No price', 'Graded', 'My prices')]; shot('binder-filter'); check(len(bs) == 5 and all(b[2] <= 1080 for b in bs), 'all five filters fit', bs)
    tap('^Graded$'); time.sleep(2); check(names() == ['Charizard'], 'filters the cards', names()); see('^Filter: Graded', 'the button shows the filter'); shot('binder-graded'); tap('^Filter: Graded'); tap('^All$'); time.sleep(2)
    tap('^Search$'); time.sleep(3); shot('binder-search'); check(not find('^Browse$', 2), 'the tabs step aside for the keyboard'); type_('torracat'); b = edit(); shot('binder-typed'); check(bool(b) and 1000 < b[1] < 1700, 'the search box sits above the keyboard', b); check(names() == ['Torracat'], 'search finds the card', names()); back(); see('^Browse$', 'and come back'); tap('^Close search$'); time.sleep(2); check(len(names()) > 5, 'closing the search shows every card')
    up(); shot('binder-tucked'); check(not find('^Sort$', 2) and bool(find('^Browse$', 3)), 'the row tucks away scrolling down, the tabs stay'); down(); see('^Sort$', 'and comes back scrolling up'); start(); tap('^Binder$'); time.sleep(5)
def version(): return re.findall(r'versionName=(\S+)|versionCode=(\d+)', sh('shell', 'dumpsys', 'package', APP))[:2]
API = int(sh('shell', 'getprop', 'ro.build.version.sdk') or 0); T = date.today(); day = lambda n: (T - timedelta(days=n)).isoformat()
boot(); sh('logcat', '-c')
sh('uninstall', APP); old = sh('install', 'old.apk'); print('OLD', old.strip()[-200:], version(), flush=True); upgraded = 'Success' in old
# The published version is built for real phones and can't run here, so this only proves Android accepts the update over it
r = sh('install', '-r', NEW); check(upgraded and 'Success' in r, 'installs over 1.4.1', version(), r.strip()[-120:])
sh('shell', 'pm', 'grant', APP, 'android.permission.CAMERA'); start(); see('Start your binder', 'opens', 90); shot('empty')
sh('root'); time.sleep(5); OWN = sh('shell', 'stat', '-c', '%U:%G', DB).strip(); stop()
S = [('sv03-223', 'Obsidian Flames', 'Charizard ex', '223', 197, 'sv03', 'sv', 'holo', 'Holo', 'NM', '', '', 118.4, 'market', 96), ('sm1-25', 'Sun and Moon', 'Torracat', '25', 149, 'sm1', 'sm', 'reverse', 'Reverse Holo', 'LP', '', '', 1.1, 'manual', None), ('sm1-18', 'Sun and Moon', 'Bounsweet', '18', 149, 'sm1', 'sm', 'normal', 'Normal', 'NM', '', '', 5.64, 'market', 4.5),
 ('base1-4', 'Base Set', 'Charizard', '4', 102, 'base1', 'base', 'holo', 'Holo', 'NM', 'PSA', '9', 2400, 'manual', 1800), ('sm1-28', 'Sun and Moon', 'Psyduck', '28', 149, 'sm1', 'sm', 'unknown', 'Printing not set', 'NM', '', '', None, None, None), ('sm1-59', 'Sun and Moon', 'Drowzee', '59', 149, 'sm1', 'sm', 'normal', 'Normal', 'MP', '', '', 2.1, 'market', 1),
 ('swsh3-136', 'Darkness Ablaze', 'Furret', '136', 189, 'swsh3', 'swsh', 'normal', 'Normal', 'HP', '', '', None, None, None)] + [(f'sm1-{n}', 'Sun and Moon', f'Card {n}', str(n), 149, 'sm1', 'sm', 'normal', 'Normal', 'NM', '', '', n / 20, 'market', None) for n in range(60, 100)]
q = lambda v: 'NULL' if v is None else str(v) if isinstance(v, (int, float)) else f"'{v}'"
for c in reversed(S):
    e = sql(f"INSERT INTO items (cardId,lang,setName,name,num,official,setId,serieId,variantKey,variantLabel,condition,grader,grade,price,currency,priceBasis,priceSource,priceUpdatedAt,needsReview,createdAt) VALUES ({q(c[0])},'en',{','.join(map(q, c[1:13]))},{q('USD' if c[12] else None)},{q(c[13])},{q('tcgplayer' if c[13] == 'market' else c[13])},'{day(0)}T10:00:00Z',{1 if c[7] == 'unknown' else 0},'{day(0)}'); INSERT INTO lots (itemId,qty,unitCost,currency,acquiredAt) VALUES (last_insert_rowid(),1,{q(c[14])},{q('USD' if c[14] else None)},'{day(30)}');")
    if e: print('SQL', e)
import math
sql('INSERT INTO price_history VALUES ' + ','.join(f"('{i}','en','{k}','tcgplayer','{day(n)}',{round(p * (1 - n / 700 + .04 * math.sin(n / 5)) if n else p, 2)},'USD')" for i, k, p in (('sm1-18', 'normal', 5.64), ('sv03-223', 'holo', 118.4), ('sm1-59', 'normal', 2.1)) for n in range(0, 130)))
sql('INSERT INTO value_history VALUES ' + ','.join(f"('{day(n)}','USD',{2528 - n * 3 + 60 * math.sin(n / 6)},1900,47)" for n in range(0, 90)))
sql("INSERT INTO checks (cardId,lang,variantKey,condition,grader,grade,source,amount,currency,checkedAt,used) VALUES ('sm1-18','en','normal','NM','','','ebay',5.1,'USD','" + day(40) + "T17:00:00.000Z',0); INSERT INTO wishlist (cardId,lang,variantKey,variantLabel,target,currency,name,setName,num,official,setId,serieId,price,priceCurrency,addedAt) VALUES ('sm1-60','en','normal','Normal',2,'USD','Hypno','Sun and Moon','60',149,'sm1','sm',1.5,'USD','" + day(3) + "')")
sql("""INSERT OR REPLACE INTO settings VALUES ('settings','{"auto":false}')"""); own()
before = sql('SELECT count(*), round(sum(price),2), (SELECT count(*) FROM lots), (SELECT count(*) FROM price_history), (SELECT count(*) FROM checks) FROM items'); own()
r = sh('install', '-r', NEW)
check(any(v == '1.5.0' for v, _ in version()) and any(c == '25' for _, c in version()), 'shows as 1.5.0', version())
stop(); sh('shell', 'screenrecord --time-limit 7 /sdcard/l.mp4 & sleep 1; am start -n ' + APP + '/.MainActivity; wait'); sh('pull', '/sdcard/l.mp4', 'smoke/launch.mp4'); time.sleep(4)
check(sql('SELECT count(*), round(sum(price),2), (SELECT count(*) FROM lots), (SELECT count(*) FROM price_history), (SELECT count(*) FROM checks) FROM items') == before, 'every card, purchase and price is still there', before); own()
start(); see('^Update prices$', 'Home'); time.sleep(3); shot('home'); up(); shot('home-down')
tap('^Binder$'); time.sleep(6); shot('binder'); sh('shell', 'input', 'swipe', '540', '1500', '540', '1240', '600'); time.sleep(3); shot('binder-under-glass'); dock_checks();  tap('^Show as list$'); time.sleep(3); shot('binder-list'); tap('^Show as grid$')
time.sleep(3)
for name in ['Charizard ex', 'Bounsweet', 'Torracat', 'Psyduck', 'Charizard, 4']:
    tap(f'^{name}'); time.sleep(5); s = name.split(',')[0].replace(' ', '-').lower() + ('-graded' if '4' in name else ''); shot('card-' + s)
    if name in ('Charizard ex', 'Bounsweet'): w = [a or d for a, d, c, b in nodes()]; check(any(x.endswith('set symbol') for x in w), 'set symbol: ' + name); check(('AKIRA EGAWA' if name != 'Bounsweet' else 'Akira Komayama') in w, 'artist: ' + name)
    if name == 'Bounsweet': up(); shot('card-down'); tap('^Edit card$|^Add a purchase$'); time.sleep(3); shot('sheet'); g = find('^How many$|^Condition$'); sh('shell', 'input', 'swipe', '540', str(g[1] - 90), '540', str(g[1] + 600), '300'); time.sleep(2); check(not find('^How many$|^Condition$', 2), 'pulling a pop-up down closes it'); shot('sheet-closed'); down()
    back(); time.sleep(1)
tap('^Bounsweet'); time.sleep(3); tap('^Remove from binder$'); time.sleep(2); shot('confirm'); tap('^Cancel$'); tap('^See prices on TCGplayer$'); time.sleep(8); sh('shell', 'am', 'start', '-n', f'{APP}/.MainActivity'); time.sleep(4); see('^Did you find a price', 'price question'); shot('price-question'); tap('^Skip$')
tap('^Card details$'); time.sleep(6); shot('details'); up(); shot('details-down'); down(); tap('^Add to binder$'); time.sleep(3); shot('add'); back(); back(); back()
tap('^Home$'); time.sleep(2); tap('^Wishlist$'); time.sleep(3); shot('wishlist'); back(); tap('^Settings$'); time.sleep(2); shot('settings'); seek('^Live blur'); tap('^Live blur: on$', 8) if API >= 31 else None; back(); tap('^Binder$'); time.sleep(4); shot('no-blur'); tap('^Home$'); time.sleep(1); tap('^Settings$'); time.sleep(2); seek('^Live blur'); tap('^Live blur: off$', 8) if API >= 31 else check(not find('^Live blur', 2), 'older phones have no blur switch'); up(); up(); shot('settings-down'); back(); tap('^Trade calculator$'); time.sleep(2); tap('^My binder$'); time.sleep(2); shot('trade-pick'); tap('^Charizard ex$'); time.sleep(2); shot('trade'); back()
tap('^Browse$'); time.sleep(4); shot('browse'); b = next((b for a, d, c, b in nodes() if c.endswith('EditText')), None)
if b: sh('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2)); time.sleep(1); type_('charizard'); time.sleep(5); back(); time.sleep(2); shot('browse-search'); up(); shot('browse-under-glass')
# The optional JustTCG key: nothing extra without one, a wrong one is turned down, prices are shown first and only used when asked
fake_just.serve(); ITEM = lambda i: sql(f"SELECT round(price,2), priceBasis, priceSource FROM items WHERE cardId='{i}' LIMIT 1")
def look(name): start(); tap('^Binder$'); time.sleep(4); tap(f'^{name}'); time.sleep(5)
def settings_key():
    start(); tap('^Settings$'); time.sleep(2)
    for _ in range(5):
        b = find('^Save key$|^Remove key$', 2)
        if b and b[3] < 1850: break
        sh('shell', 'input', 'swipe', '540', '1500', '540', '1000', '500'); time.sleep(1.5)
def paste(k):
    b = next(b for a, d, c, b in nodes() if c.endswith('EditText')); sh('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2)); time.sleep(1.5); type_(k); back(); time.sleep(1); tap('^Save key$'); time.sleep(6)
look('Bounsweet'); check(not find('^Get .* price$', 3), 'no extra button without a key')
settings_key(); shot('key-empty'); paste('tcg_wrongkey000000'); see('did not accept this key', 'JustTCG itself turns down a wrong key'); shot('key-wrong'); check(('real', '/v1/games', 401) in fake_just.seen or ('real', '/v1/games', 403) in fake_just.seen, 'real answer to a wrong key', fake_just.seen)
settings_key(); paste(fake_just.KEY); see('^Key saved, ending in 7890', 'the key is saved'); see('^It works', 'and works'); shot('key-saved')
was = ITEM('sm1-18'); look('Bounsweet'); shot('get-price'); tap('^Get Near Mint price$'); see('^[$]4[.]31$', 'finds the price'); shot('just-price'); tap('^Keep what I have$'); check(ITEM('sm1-18') == was, 'looking changes nothing', was)
tap('^Get Near Mint price$'); time.sleep(3); tap('^Use this price$'); time.sleep(4); check(ITEM('sm1-18') == '4.31|manual|checked-justtcg', 'the price is used', ITEM('sm1-18')); shot('just-used'); up(); shot('just-history')
look('Torracat'); tap('^Get Lightly Played price$'); see('no current price', 'says when a price ran out'); shot('just-old'); check(ITEM('sm1-25').startswith('1.1|manual|manual'), 'a typed price is untouched', ITEM('sm1-25'))
sql("UPDATE items SET condition='NM' WHERE cardId='sm1-25'"); own(); look('Torracat'); tap('^Get Near Mint price$'); see('typed in .* yourself', 'warns before replacing a typed price'); shot('just-typed'); tap('^Keep what I have$')
look('Charizard, 4'); check(not find('^Get .* price$', 3), 'graded cards have no button')
check('testkey' not in sql('SELECT group_concat(value) FROM settings'), 'the key is not in the database'); own()
x = sh('shell', f'cat /data/data/{APP}/shared_prefs/SecureStore.xml'); check(len(x) > 50 and 'testkey' not in x, 'the key is encrypted', len(x))
sh('shell', 'svc', 'wifi', 'disable'); sh('shell', 'svc', 'data', 'disable'); time.sleep(3); look('Bounsweet'); tap('^Get Near Mint price$'); see('Could not reach JustTCG', 'says when offline', 40); shot('just-offline'); sh('shell', 'svc', 'wifi', 'enable'); sh('shell', 'svc', 'data', 'enable'); time.sleep(10)
settings_key(); tap('^Remove key$'); time.sleep(1); tap('^Remove$'); time.sleep(2); see('^JustTCG key$', 'the key can be removed'); look('Bounsweet'); check(not find('^Get .* price$', 3), 'and the button goes away'); stop()

# The most text a card page can hold, at the normal size and with large text turned on in Android
stop(); sql("UPDATE items SET setName='Unseen Forces Unown Collection', location='the blue binder', condition='LP' WHERE cardId='sm1-25'; UPDATE lots SET qty=2 WHERE itemId IN (SELECT id FROM items WHERE cardId='sm1-25')"); own()
start(); tap('^Binder$'); time.sleep(4); tap('^Torracat'); time.sleep(5); shot('card-long'); see('^Edit card$', 'Edit card is still there')
sh('shell', 'settings', 'put', 'system', 'font_scale', '1.3'); start(); tap('^Binder$'); time.sleep(4); tap('^Torracat'); time.sleep(5); shot('card-large-text'); back(); time.sleep(1); shot('binder-large-text'); tap('^Filter: All'); shot('filter-large-text'); sh('shell', 'settings', 'put', 'system', 'font_scale', '1.0')
start(); tap('^Browse$'); time.sleep(3); tap('^Sun .*Moon, '); time.sleep(6); shot('set')
tap('^Scan$'); time.sleep(6); shot('scan')
# Singles and Bulk without the camera: cards are picked by name, so the counts are exact
def cards(): return next((int(m[1]) for a, d, c, b in nodes() for m in [re.match(r'Review (\d+) card', a or d)] if m), 0)
def said(p): return next((a or d for a, d, c, b in nodes() if re.search(p, a) or re.search(p, d)), None)
def pick(q, num):
    tap('^By name$'); b = next((b for a, d, c, b in nodes() if c.endswith('EditText')), None)
    sh('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2)); time.sleep(1); type_(q); time.sleep(4)
    if not any(c.endswith('EditText') and a == q for a, d, c, b in nodes()): sh('shell', 'input keyevent 123; for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18; do input keyevent 67; done'); type_(q); time.sleep(6)  # a slow test phone can drop letters
    hit = [b for a, d, c, b in nodes() if num in a + d and not c.endswith('EditText')]
    if not hit: check(False, 'found by name: ' + q); shot('not-found'); back(); return
    sh('shell', 'input', 'tap', str((hit[0][0] + hit[0][2]) // 2), str((hit[0][1] + hit[0][3]) // 2)); time.sleep(.8)
def undo(name):  # taps first: on a slow test phone a picture takes longer than the banner stays. Extra taps land on plain text.
    t0 = time.time()
    for _ in range(4): sh('shell', 'input', 'tap', '923', str(ROW - 194)); print('TAP', round(time.time() - t0, 1), end=' ', flush=True); time.sleep(.6)
    shot(name + '-undone'); print(flush=True)
AUTO = None
for _ in range(20):  # the fake camera scene can look like a card, and its question can open again before the switch is found
    ns = nodes(); words = [a or d for a, d, c, b in ns]
    if 'Auto off' in words and 'By name' in words: break
    b = next((b for a, d, c, b in ns if a == 'Auto on'), None); AUTO = b or AUTO; ask = any(w.startswith('Which one') for w in words)
    if AUTO: sh('shell', ('input keyevent 4; sleep 0.6; ' if ask else '') + f'input tap {(AUTO[0] + AUTO[2]) // 2} {(AUTO[1] + AUTO[3]) // 2}'); time.sleep(1)
    elif ask: back()
base = cards(); print('ALREADY ON THE LIST', base, flush=True)
tap('^Card language: English'); check(bool(said('^Card language: Japanese')), 'the flag switches to Japanese'); shot('scan-japanese'); tap('^Card language: Japanese')
M = find('^Scan mode: Singles'); tap('^Scan mode: Singles'); ns = nodes(); w = [d or a for a, d, c, b in ns]; check('Bulk' in w and 'Singles' in w and not any(x.startswith('Auto o') for x in w), 'the modes slide out over the other buttons'); O = next((b for a, d, c, b in ns if d == 'Bulk'), M); time.sleep(10)
def other_mode():
    global M, O; n = find('^Scan mode: '); O = (O[0], n[1], O[2], n[3]); M = n  # the row moves up when the Review button appears
    sh('shell', f'input tap {(M[0] + M[2]) // 2} {(M[1] + M[3]) // 2}; sleep 1; input tap {(O[0] + O[2]) // 2} {(O[1] + O[3]) // 2}'); time.sleep(2)  # in one go: a slow test phone takes longer to look than the choices stay open
other_mode(); check(bool(said('^Scan mode: Bulk')), 'switches to Bulk')
pick('Bounsweet 18/149', '18/149'); time.sleep(8); ROW = next(b[1] for a, d, c, b in nodes() if d.startswith('Scan mode')); check(cards() == base + 1, 'first copy', cards())
pick('Bounsweet 18/149', '18/149'); undo('bulk-two'); check(cards() == base + 1, 'Undo takes back the second copy', cards())
pick('Bounsweet 18/149', '18/149'); time.sleep(8); check(cards() == base + 2, 'Bulk counts a second copy', cards())
pick('Torracat 25/149', '25/149'); undo('bulk-new'); check(cards() == base + 2, 'Undo takes back a new card', cards())
other_mode(); check(bool(said('^Scan mode: Singles')), 'and back to Singles'); pick('Bounsweet 18/149', '18/149'); shot('singles-again'); time.sleep(4); check(cards() == base + 2, 'Singles leaves the count alone', cards())
tap('^Review [0-9]'); time.sleep(3); tap('^Add another version of Bounsweet'); check(bool(said(f'^{base + 3} scanned')), 'another version is added'); shot('version')
bs = [b for a, d, c, b in nodes() if a == 'Reverse Holo']; check(len(bs) == 2, 'two rows with their own printing', len(bs))
if len(bs) == 2:
    sh('shell', 'input', 'tap', str((bs[1][0] + bs[1][2]) // 2), str((bs[1][1] + bs[1][3]) // 2)); time.sleep(1); b = next(b for a, d, c, b in nodes() if a == 'Normal'); sh('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2)); time.sleep(1); shot('version-set')
tap('^Add [0-9]+ to binder'); time.sleep(5); check(cards() == 0, 'the list is empty after saving')
rows = sql("SELECT i.variantKey, SUM(l.qty) FROM items i JOIN lots l ON l.itemId = i.id WHERE i.cardId = 'sm1-18' GROUP BY i.variantKey ORDER BY 1"); print('SAVED', rows.split(), flush=True)
pick('Bounsweet 18/149', '18/149'); time.sleep(4); check(cards() == 1, 'a card in the Binder can be scanned again in Singles', cards())
# Lookup: prices without adding anything, one request a card, and a list that outlives the app
def auto_off():
    global AUTO
    for _ in range(20):
        ns = nodes(); words = [a or d for a, d, c, b in ns]
        if 'Auto off' in words and 'By name' in words: break
        b = next((b for a, d, c, b in ns if a == 'Auto on'), None); AUTO = b or AUTO; ask = any(w.startswith('Which one') or w.startswith('I bought it') for w in words)
        sh('shell', ('input keyevent 4; sleep 0.6; ' if ask else '') + f'input tap {(AUTO[0] + AUTO[2]) // 2} {(AUTO[1] + AUTO[3]) // 2}'); time.sleep(1)
def lookups(): return [x for x in fake_just.seen if x[0] == 'fake' and x[1] == '/v1/cards']
def mode_to(name):
    m = find('^Scan mode: '); y = (m[1] + m[3]) // 2; order = {'Singles': 0, 'Bulk': 1, 'Lookup': 2}; cur = next((d or a).split(': ')[1] for a, d, c, b in nodes() if (d or a).startswith('Scan mode: ')); row = [cur] + [k for k in order if k != cur]
    sh('shell', f'input tap {(m[0] + m[2]) // 2} {y}; sleep 1; input tap {42 + (2 * row.index(name) + 1) * 996 // 6} {y}'); time.sleep(2)
def rows_now(): r = sql('SELECT count(*), (SELECT count(*) FROM lots) FROM items'); own(); return r
def give(p):
    b = edit(); sh('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2)); time.sleep(1.5); type_(p); shot('lookup-typing'); back()
stop(); start(); tap('^Scan$'); time.sleep(6)
auto_off()
mode_to('Lookup'); check(bool(said('^Scan mode: Lookup')), 'switches to Lookup'); shot('lookup-mode'); had = rows_now(); tray0 = cards()
pick('Bounsweet 18/149', '18/149'); time.sleep(5); shot('lookup-no-key'); see('need a JustTCG key', 'works without a key'); tap('^Normal$'); see('^Market, any condition$', 'with the market price'); back(); time.sleep(1)
settings_key(); paste(fake_just.KEY); see('^Key saved', 'key saved again')
start(); tap('^Scan$'); time.sleep(5); auto_off(); check(bool(said('^Scan mode: Lookup')), 'the app opens in Lookup again')
n0 = len(lookups()); pick('Bounsweet 18/149', '18/149'); time.sleep(6); see('^Pick the printing first', 'asks for the printing'); shot('lookup-open'); tap('^Normal$'); time.sleep(2)
w = [d or a for a, d, c, b in nodes()]; check(all(x in w for x in ('Near Mint, $4.31', 'Lightly Played, $3.45', 'Moderately Played, $2.59', 'Heavily Played, $1.72', 'Damaged, $0.86')), 'all five prices at once', [x for x in w if '$' in x]); check(len(lookups()) == n0 + 1, 'for one lookup', lookups()[n0:])
tap('^Lightly Played, '); time.sleep(1); give('3.00'); see('^87% of the LP price, [$]0[.]45 under$', 'compares the asking price'); shot('lookup-price'); tap('^Reverse Holo$'); see('no current LP price', 'says when a price ran out'); shot('lookup-old'); tap('^Normal$'); time.sleep(1); check(rows_now() == had, 'looking adds nothing', had)
tap('^eBay sold$'); time.sleep(8); sh('shell', 'am', 'start', '-n', f'{APP}/.MainActivity'); time.sleep(4); see('^Did you find a price', 'the eBay question comes on top'); shot('lookup-ebay'); tap('^Skip$'); see('^I bought it for [$]3[.]00$', 'and the panel is still there')
tap('^Wishlist$'); see('^On wishlist$', 'saved to the wishlist'); back(); time.sleep(1)
pick('Torracat 25/149', '25/149'); time.sleep(5); tap('^Reverse Holo$'); tap('^Near Mint, '); time.sleep(2); back(); time.sleep(1); see('^Looked at: [0-9]+ cards$', 'the list counts them')
pick('Bounsweet 18/149', '18/149'); time.sleep(4); check(len([x for x in lookups()[n0:]]) == 2, 'seeing a card again uses no lookup', len(lookups()) - n0); back(); time.sleep(1)
stop(); had2 = sql("SELECT length(value) FROM settings WHERE key='looked'"); own(); print('LIST SIZE', had2); start(); tap('^Scan$'); time.sleep(4); auto_off()
tap('^Looked at: '); time.sleep(2); shot('looked-at'); w = [a or d for a, d, c, b in nodes()]; check('Asking $3.00' in w and '87%' in w and any(x.startswith('Clears in 24') for x in w), 'the list outlives the app', w[-30:])
tap('^Bounsweet, '); time.sleep(3); see('^87% of the LP price', 'and opens with what was picked'); tap('^I bought it for'); time.sleep(4); r = sql("SELECT i.variantKey, i.condition, l.unitCost, l.currency, i.priceSource FROM items i JOIN lots l ON l.itemId=i.id WHERE i.cardId='sm1-18' AND i.condition='LP'"); own(); check(r.startswith('normal|LP|3.0|USD|'), 'I bought it adds the card with what was paid', r)
stop(); sql("UPDATE settings SET value=replace(value, '\"at\":17', '\"at\":16') WHERE key='looked'"); print(sql("SELECT substr(value,1,300) FROM settings WHERE key='looked'")); own(); start(); time.sleep(3); g = sql("SELECT value FROM settings WHERE key='looked'"); own(); check(g == '[]', 'cards older than a day are deleted when the app opens', g[:80])
# Prices while browsing: a tag on every card, market prices for a whole set, and the same panel without a seller
fetched = lambda: int(sql("SELECT count(*) FROM card_cache WHERE cardId LIKE 'sm1-%'") or 0)
start(); tap('^Browse$'); time.sleep(3); tap('^Sun .*Moon, '); time.sleep(6); tags = [d for a, d, c, b in nodes() if d.startswith('Prices for ')]; check(len(tags) >= 9, 'a tag on every card', tags[:4]); shot('set-tags'); f0 = fetched(); own()
tap('^Show prices$'); time.sleep(14); shot('set-prices'); tags = [d for a, d, c, b in nodes() if d.startswith('Prices for ')]; check(sum('$' in d for d in tags) >= 6, 'market prices fill in', tags); f1 = fetched(); own(); check(f0 <= f1 <= f0 + 30, 'at most the cards on screen are asked about', (f0, f1))
up(); time.sleep(10); shot('set-prices-down'); f2 = fetched(); own(); tags = [d for a, d, c, b in nodes() if d.startswith('Prices for ')]; check(sum('$' in d for d in tags) >= 6 and f2 < 90, 'and more while scrolling', f2); down(); tap('^Hide prices$'); time.sleep(1); check(not any('$' in d for a, d, c, b in nodes() if d.startswith('Prices for ')), 'and they can be hidden')
start(); tap('^Browse$'); time.sleep(3); b = edit(); sh('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2)); time.sleep(1); [type_(p) for p in ('Boun', 'sweet', ' 18/', '149')]; time.sleep(4); shot('search-tags'); n1 = len(lookups()); tap('^Prices for Bounsweet 18'); time.sleep(6); tap('^Normal$'); time.sleep(3); shot('browse-panel'); w = [d or a for a, d, c, b in nodes()]
check('Near Mint, $4.31' in w and 'Damaged, $0.86' in w and "They're asking" not in w, 'the panel shows every condition, without a seller'); check(len(lookups()) == n1 + 1, 'one lookup', len(lookups()) - n1); tap('^Lightly Played, '); time.sleep(1); see('^TCGplayer$', 'the market price beside it'); shot('browse-panel-lp')
back(); time.sleep(1); tap('^Prices for Bounsweet 18'); time.sleep(4); check(len(lookups()) == n1 + 1, 'opening it again uses none'); tap('^Reverse Holo$'); tap('^Moderately Played, '); tap('^Add to binder$'); time.sleep(3); shot('browse-add'); had = rows_now(); tap('^Add to binder$'); time.sleep(4); r = sql("SELECT count(*) FROM items WHERE cardId='sm1-18' AND variantKey='reverse' AND condition='MP'"); own(); check(r == '1', 'adds what was picked on the panel', r)
g = sql("SELECT value FROM settings WHERE key='looked'"); own(); check('"quiet":true' in g, 'kept for the day'); start(); tap('^Scan$'); time.sleep(4); auto_off(); check(not find('^Looked at', 2), 'but not on the Lookup list')
# Cards without a listing number are searched for by name, number and set. Logo-stamped reverse holos get the reverse holo price
def browse_to(parts, tag):
    start(); 
    if find('^Skip$', 2): tap('^Skip$'); time.sleep(2)  # the fake camera scene can be taken for a card, and a stray tap then opens a shop
    tap('^Browse$'); time.sleep(3); b = edit(); sh('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2)); time.sleep(1); [type_(p) for p in parts]; time.sleep(4); n = len(lookups()); tap(tag); time.sleep(7); return n
def panel(): return [d or a for a, d, c, b in nodes()]
# A phone where 1.3.1 looked for Beedrill today and found nothing still has that answer saved
stop(); old = json.loads(sql("SELECT value FROM settings WHERE key='looked'") or '[]'); old.insert(0, dict(id='ex11-1', lang='en', name='Beedrill \u03b4', setName='Delta Species', num='1', official=113, setId='ex11', serieId='ex', at=int(time.time() * 1000) - 60000, variantKey='holo', variantLabel='Holo', condition=None, ask='', body=dict(data=[], found=None), price=None, general=False, quiet=True))
sql("UPDATE settings SET value='" + json.dumps(old).replace("'", "''") + "' WHERE key='looked'"); own()
n = browse_to(('Beed', 'rill', ' 1/', '113'), '^Prices for Beedrill . 1'); tap('^Holo$'); time.sleep(2); shot('delta-holo'); w = panel(); check('Near Mint, $101.50' in w and 'Damaged, $20.30' in w, 'a delta card is priced, even after a failed search', [x for x in w if '$' in x])
check(len(lookups()) == n + 1 and lookups()[-1][2].get('tcgplayerId') == '83775', 'with one lookup, by its number', lookups()[n:])
tap('^Set Logo Holo$'); time.sleep(2); shot('delta-stamped'); w = panel(); check('Near Mint, $2.20' in w, 'and its stamped version gets the reverse holo price', [x for x in w if '$' in x]); back(); time.sleep(1); tap('^Prices for Beedrill . 1'); time.sleep(4); check(len(lookups()) == n + 1, 'opening it again uses none')
n = browse_to(('Mew', 'two', ' 24/', '110'), '^Prices for Mewtwo . 24'); tap('^Normal$'); time.sleep(2); w = panel(); check('Near Mint, $4.31' in w and len(lookups()) == n + 1 and lookups()[-1][2].get('tcgplayerId') == '87426', 'so is one from Holon Phantoms', lookups()[n:]); shot('delta-holon')
n = browse_to(('Mach', 'amp', ' XY', '13'), '^Prices for Machamp XY13'); w = panel(); check(len(lookups()) == n + 1 and not any('no single card' in x for x in w), 'a card without a number is still searched for, with one lookup', lookups()[n:]); shot('search-one')
n = browse_to(('Ches', 'naught', ' XY', '68'), '^Prices for Chesnaught XY68'); w = panel(); check(len(lookups()) == n + 2 and not any('no single card' in x for x in w), 'or two when the set has another name there', lookups()[n:])
n = browse_to(('Trev', 'enant', ' XY', '94'), '^Prices for Trevenant XY94'); w = panel(); check(len(lookups()) == n + 1 and any('no single card that matches this name, number and set' in x for x in w), 'two cards that could fit are never guessed between', w[-8:]); shot('delta-unsure')
n = browse_to(('Oma', 'star', ' 20/', '108'), '^Prices for Omastar 20'); tap('^Set Logo Normal$'); time.sleep(2); shot('stamped'); w = panel(); check('Near Mint, $2.20' in w and len(lookups()) == n + 1, 'a logo-stamped card gets the reverse holo price', [x for x in w if '$' in x])
# Daily dollar prices, from the real file. Two cards that only have euros, and one of them typed in by hand
stop()
for i, name, num, price, cur, basis, src in (('ex15-30', 'Flaaffy \u03b4', '30', 2.39, 'EUR', 'market', 'cardmarket'), ('ex15-41', 'Togepi \u03b4', '41', 1.98, 'EUR', 'market', 'cardmarket'), ('ex15-31', 'Horsea \u03b4', '31', 5, 'EUR', 'manual', 'manual')):
    e = sql(f"INSERT INTO items (cardId,lang,setName,name,num,official,setId,serieId,variantKey,variantLabel,condition,grader,grade,price,currency,priceBasis,priceSource,priceUpdatedAt,needsReview,createdAt) VALUES ('{i}','en','Dragon Frontiers','{name}','{num}',101,'ex15','ex','normal','Normal','NM','','',{price},'{cur}','{basis}','{src}','{day(1)}T00:00:00.000Z',0,'2027-01-01T00:00:00.000Z'); INSERT INTO lots (itemId, qty) SELECT max(id), 1 FROM items")
    if e: print('SQL', e)
# The card list as an older version left it: no TCGplayer numbers for these cards, and never compared with the shipped list
CAT = DB.replace('pokebinder.db', 'catalog-2.db')
def csql(q):
    open('/tmp/c.sql', 'w').write(q + '\n'); sh('push', '/tmp/c.sql', '/data/local/tmp/c.sql'); r = sh('shell', f'sqlite3 {CAT} < /data/local/tmp/c.sql 2>&1').strip(); sh('shell', f'chown {OWN} {CAT}*; restorecon {CAT}*'); return r
print('ERASE', csql("UPDATE cards SET vs='[{\"t\":\"normal\",\"cm\":277235},{\"t\":\"normal\",\"st\":[\"set-logo\"]},{\"t\":\"reverse\",\"cm\":277235}]' WHERE lang='en' AND id='ex15-30'; UPDATE cards SET vs='[{\"t\":\"normal\",\"cm\":277246},{\"t\":\"normal\",\"st\":[\"set-logo\"]},{\"t\":\"reverse\",\"cm\":277246}]' WHERE lang='en' AND id='ex15-41'; DELETE FROM meta WHERE key='restored'; SELECT id, vs FROM cards WHERE lang='en' AND id IN ('ex15-30','ex15-41');"))
sql("DELETE FROM card_cache WHERE cardId LIKE 'ex15-%'; INSERT OR REPLACE INTO price_history VALUES " + ','.join(f"('ex15-28','en','normal','tcgplayer','{day(n)}',{5 + n},'USD')" for n in range(1, 6)))
sql("UPDATE settings SET value=replace(value, '\"auto\":false', '\"auto\":true') WHERE key='settings'"); print('SETTINGS', sql("SELECT value FROM settings WHERE key='settings'")); own(); torr = ITEM('sm1-25')
start(); time.sleep(50); shot('daily-home'); rows = {i: sql(f"SELECT currency, priceBasis, priceSource, price FROM items WHERE cardId='{i}'") for i in ('ex15-30', 'ex15-41', 'ex15-31')}; own(); print('DAILY', rows)
check(rows['ex15-30'].startswith('USD|market|tcgplayer') and rows['ex15-41'].startswith('USD|market|tcgplayer'), 'cards that only had euros get dollars', rows); check(rows['ex15-31'].startswith('EUR|manual|manual|5'), 'a typed price stays', rows['ex15-31']); check(ITEM('sm1-25') == torr, 'and so does another', torr); own()
back_ = csql("SELECT vs FROM cards WHERE lang='en' AND id IN ('ex15-30','ex15-41'); SELECT value FROM meta WHERE key='restored';"); check('85487' in back_ and '89938' in back_, 'erased listing numbers are back', back_); check('shipped.db' not in sh('shell', 'ls', CAT.rsplit('/', 1)[0]), 'and the copy used for that is gone')
start(); tap('^Binder$'); time.sleep(5); shot('daily-binder')
# A printing without a price, picked while the chart of another one is showing, used to close the app
start(); tap('^Browse$'); time.sleep(3); b = edit(); sh('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2)); time.sleep(1); [type_(p) for p in ('Drag', 'onair', ' 28/', '101')]; time.sleep(4); tap('^Dragonair'); time.sleep(8); shot('chart'); pid = sh('shell', 'pidof', APP).strip(); w = [d or a for a, d, c, b in nodes()]; check(any(', TCGplayer' in x for x in w), 'the chart shows', w[-20:])
seek('^Pre.?[Rr]elease Normal$'); tap('^Pre.?[Rr]elease Normal$'); time.sleep(4); shot('no-price'); check(bool(pid) and sh('shell', 'pidof', APP).strip() == pid, 'a printing without a price opens without closing the app', pid); w = [d or a for a, d, c, b in nodes()]; check('No price' in w and not any(', TCGplayer' in x for x in w), 'and the old chart is gone', w[-20:]); tap('^Set Logo Normal$'); time.sleep(3); tap('^Normal$'); time.sleep(3); check(sh('shell', 'pidof', APP).strip() == pid, 'nor does going back')
got = lambda: int(sql('SELECT count(*) FROM card_cache') or 0)
stop(); sql("DELETE FROM card_cache WHERE cardId LIKE 'sm1-%'"); own(); start(); time.sleep(30); g0 = got(); own(); tap('^Browse$'); time.sleep(3); tap('^Sun .*Moon, '); time.sleep(6)
if find('^Show prices$', 3): tap('^Show prices$')
time.sleep(3); tags = [d for a, d, c, b in nodes() if d.startswith('Prices for ')]; shot('daily-set'); check(sum('$' in d for d in tags) >= 9, 'a page of prices is there at once', tags); up(); up(); time.sleep(2); tags = [d for a, d, c, b in nodes() if d.startswith('Prices for ')]; check(sum('$' in d for d in tags) >= 6, 'also after scrolling', tags); g1 = got(); own(); check(g1 == g0, 'without asking TCGdex', (g0, g1))
sh('shell', 'svc', 'wifi', 'disable'); sh('shell', 'svc', 'data', 'disable'); time.sleep(3); start(); time.sleep(6); tap('^Browse$'); time.sleep(3); b = edit(); sh('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2)); time.sleep(1); [type_(p) for p in ('Cele', 'bi', ' 100/', '113')]; time.sleep(4); shot('daily-offline')
tag = find('^Prices for ', 4); tap('^Prices for '); time.sleep(12); ch = next((a for a, d, c, b in nodes() if a in ('Holo', 'Normal')), None); tap(f'^{ch}$') if ch else None; time.sleep(3); shot('daily-offline-panel'); w = panel(); check(any(re.match(r'^[$][0-9]', x) for x in w), 'a card never opened before has a price offline', w[:30]); sh('shell', 'svc', 'wifi', 'enable'); sh('shell', 'svc', 'data', 'enable'); time.sleep(15)
sql("UPDATE settings SET value=replace(value, '\"auto\":true', '\"auto\":false') WHERE key='settings'"); own()
# Grids for search and the wishlist, and the prices button on both card pages
def browse_for(parts):
    start(); tap('^Browse$'); time.sleep(3); b = edit(); sh('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2)); time.sleep(1); [type_(p) for p in parts]; time.sleep(6)
def tops(rx): return [b[1] for a, d, c, b in nodes() if re.search(rx, d)]
stop(); sql("INSERT OR REPLACE INTO wishlist (cardId,lang,variantKey,variantLabel,target,currency,name,setName,num,official,setId,serieId,price,priceCurrency,addedAt) VALUES " + ','.join(f"('{i}','en','{k}','{k.title()}',{t},'USD','{n}','{s}','{num}',{o},'{sid}','{ser}',{p},'USD','{day(d)}')" for d, (i, k, n, s, num, o, sid, ser, p, t) in enumerate([('sv03-223', 'holo', 'Charizard ex', 'Obsidian Flames', '223', 197, 'sv03', 'sv', 93.32, 95), ('swsh7-215', 'holo', 'Umbreon VMAX', 'Evolving Skies', '215', 203, 'swsh7', 'swsh', 2030.14, 1800), ('ex15-3', 'holo', 'Heracross \u03b4', 'Dragon Frontiers', '3', 101, 'ex15', 'ex', 48.16, 40), ('ex15-97', 'holo', 'Rayquaza ex \u03b4', 'Dragon Frontiers', '97', 101, 'ex15', 'ex', 348.97, 'NULL')]))); own()
browse_for(('Char', 'izard')); shot('search-grid'); y = tops('^Charizard.*, [0-9A-Z]+(/[0-9]+)?(, own|$)|^Mega Charizard'); check(len(y) >= 6 and len([v for v in y if v == y[0]]) == 3, 'search results come as a grid, three across', y); tags = [d for a, d, c, b in nodes() if d.startswith('Prices for ')]; check(sum('$' in d for d in tags) >= 4, 'with their prices', tags)
check(bool(find('^Show as list$', 4)), 'and a button for the list'); sh('shell', 'input', 'keyevent', '111'); time.sleep(2); shot('search-grid-full'); tap('^Show as list$'); time.sleep(3); shot('search-list'); y = tops('^Prices for '); check(len(set(y)) == len(y) and len(y) >= 4, 'one under the other in the list', y)
browse_for(('Char', 'izard')); check(bool(find('^Show as grid$', 4)), 'the list is remembered'); tap('^Show as grid$'); time.sleep(3); n = find('^Add (Mega )?Charizard', 4); tap('^Add (Mega )?Charizard'); time.sleep(3); shot('search-add'); see('^Add to binder$', 'the plus opens the add page'); start(); tap('^Browse$'); time.sleep(3); check(not find('^Show as (list|grid)$', 2), 'the list of sets has no such button')
start(); tap('^Wishlist$'); time.sleep(4); shot('wishlist-grid'); w = panel(); check(any(re.search('^Charizard ex, Holo, [$]93[.]32, At your [$]95', x) for x in w) and any(re.search('^Umbreon VMAX, Holo, [$]2,030[.]14, Waiting for [$]1,800', x) for x in w), 'the wishlist grid says what each waits for', [x for x in w if '$' in x]); tap('^Show as list$'); time.sleep(2); shot('wishlist-list'); check(bool(find('^At your price of [$]95', 4)), 'and has its list too'); tap('^Show as grid$'); time.sleep(2)
tap('^Remove Heracross'); time.sleep(2); r = sql("SELECT count(*) FROM wishlist WHERE cardId='ex15-3'"); own(); check(r == '0' and not find('^Heracross', 2), 'the heart takes a card off', r)
start(); tap('^Settings$'); time.sleep(2); seek('^Name and price$'); shot('settings-grid'); tap('^Name and price$'); time.sleep(1); back(); tap('^Wishlist$'); time.sleep(3); shot('wishlist-words'); check(bool(find('^Waiting for [$]1,800', 4)), 'the setting puts the words over wishlist cards'); browse_for(('Char', 'izard')); sh('shell', 'input', 'keyevent', '111'); time.sleep(2); shot('search-words'); w = [a for a, d, c, b in nodes()]; check(sum(x.startswith('$') for x in w) >= 4 and any('Ascended Heroes' in x or 'Obsidian' in x or 'Collection' in x for x in w), 'and over search results', [x for x in w if x][:20]); tap('^Prices for (Mega )?Charizard'); time.sleep(5); check(bool(find('^Near Mint', 4)), 'which still open the prices'); start(); tap('^Settings$'); time.sleep(2); seek('^Price only$'); tap('^Price only$')
n = len(lookups()); browse_for(('Oma', 'star', ' 20/', '108')); tap('^Omastar'); time.sleep(7); shot('card-button'); tap('^Set Logo Normal$'); time.sleep(1); down(); tap('^Prices for every condition$'); time.sleep(6); shot('card-prices'); w = panel(); check('Near Mint, $2.20' in w, 'the card page shows every condition, on the printing picked there', [x for x in w if '$' in x]); check(len(lookups()) <= n + 1, 'with one lookup at most', lookups()[n:])
start(); tap('^Binder$'); time.sleep(5); tap('^Bounsweet, 18/149, Reverse Holo, Moderately Played'); time.sleep(5); shot('item-button'); tap('^Prices for every condition$'); time.sleep(6); shot('item-prices'); w = panel(); check(any(re.search('^Moderately Played, [$]', x) for x in w) and 'Near Mint, $4.31' not in w and 'Add to binder' in w, 'and so does a card in the binder, on its own printing', [x for x in w if '$' in x])
# Moving pictures of the slides, with Android's animations on
for k in ('window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'): sh('shell', 'settings', 'put', 'global', k, '1')
start(); tap('^Settings$'); up(); up(); b = find('^Scan sound: on$', 6); shot('settings-scanning'); check(bool(b), 'the sound switch is in Settings'); start(); tap('^Binder$'); time.sleep(5); F, S = find('^Filter: All'), find('^Sort$'); mid = lambda b: f'{(b[0] + b[2]) // 2} {(b[1] + b[3]) // 2}'
sh('shell', f'screenrecord --time-limit 14 /sdcard/s.mp4 & sleep 2; input tap {mid(F)}; sleep 2; input tap 120 {(F[1] + F[3]) // 2}; sleep 2; input tap {mid(S)}; sleep 2; input tap {mid(S)[:0]}110 {(S[1] + S[3]) // 2}; sleep 2; input swipe 540 1500 540 900 400; wait'); sh('pull', '/sdcard/s.mp4', 'smoke/slides.mp4')
sh('shell', 'input', 'keyevent', '3'); sh('shell', 'input', 'swipe', '540', '1900', '540', '500', '300'); time.sleep(3); shot('icons')
log = sh('logcat', '-d'); open('smoke/log.txt', 'w').write(log)
bad = [l for l in log.splitlines() if re.search(r'FATAL EXCEPTION|ReactNativeJS.*rror|worklet.*rror', l, re.I)]
print('CRASH LINES', len(bad)); print('\n'.join(bad[:30])); print('FAILS', fails); sys.exit(1 if fails or bad else 0)
