# Price look-up test: leave for a price site, come back, save, skip, get closed by Android, update from 1.2
import re, sys, time
from phone import *
APP = 'app.pokebinder.local'; DB = f'/data/data/{APP}/files/SQLite/pokebinder.db'
# The window manager's idea of focus can lag behind, so ask which app is actually running in front
def front(): return (re.search(r'topResumedActivity=.*', sh('shell', 'dumpsys', 'activity', 'activities')) or ['unknown'])[0]
def launch(): sh('shell', 'monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1'); time.sleep(6)
def gone(p, what):
    ok = find(p, 3) is None; print('OK ' if ok else 'FAIL', what, flush=True)
    if not ok: fails.append(what)
def scroll_to(p):
    for _ in range(6):
        if find(p, 2): return
        sh('shell', 'input', 'swipe', '540', '1600', '540', '900', '400'); time.sleep(1)
def away(button):
    scroll_to(button); tap(button); time.sleep(8); f = front(); print('AWAY', f, flush=True)
    if APP in f: fails.append('did not leave the app')
def back():
    for _ in range(4):
        sh('shell', 'input', 'keyevent', '4'); time.sleep(3)
        if APP in front(): return
    fails.append('Back did not return'); launch()
def field(text):
    b = next((b for a, d, c, b in nodes() if c.endswith('EditText')), None)
    if not b: fails.append('no text box'); return shot('no-box')
    sh('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2)); time.sleep(1); type_(text)
boot()
sh('shell', 'am', 'set-debug-app', '--persistent', 'com.android.chrome'); sh('shell', 'echo "chrome --disable-fre --no-first-run --no-default-browser-check" > /data/local/tmp/chrome-command-line')
sh('logcat', '-c'); launch(); see('Start your binder', 'opens', 90)
tap('^Find a card by name'); time.sleep(2); field('Torracat 25/149'); tap('^Torracat, Sun'); time.sleep(6)
tap('^Add to binder$'); time.sleep(3); tap('^Reverse Holo$'); tap('^LP$'); shot('add'); tap('^Add to binder$'); time.sleep(5)
tap('^Binder$'); time.sleep(3); shot('binder'); tap('Torracat'); see('Lightly Played', 'card page'); shot('card')
away('^See prices on TCGplayer$'); shot('tcgplayer'); back(); see('^Did you find a price', 'asks on return'); shot('popup')
tap('^Save price$'); see('Enter the price you found', 'empty price is refused')
field('1.10'); tap('^Save price$'); see('Your card now uses it', 'saved', 8); see(r'^\$1\.10$', 'card uses the price'); see('You found this on TCGplayer', 'source shown'); shot('saved')
sh('shell', 'input', 'swipe', '540', '700', '540', '1700', '300')
away('^See prices on TCGplayer$'); sh('shell', 'am', 'kill', APP); time.sleep(2); pid = sh('shell', 'pidof', APP).strip(); print('PID after kill', repr(pid))
if pid: fails.append('Android did not close the app, so that case was not tested')
back() if APP in front() else launch(); see('^Did you find a price', 'asks again after Android closed the app', 40); shot('after-kill')
tap('^HP$'); field('0.40'); see('no Heavily Played copy', 'says HP does not match', 5); shot('hp'); tap('^Save price$'); see('saved to the history', 'record kept', 8)
tap('^Binder$'); time.sleep(3); tap('^Torracat, '); see('^Edit card$', 'card opens'); see(r'^\$1\.10$', 'LP card keeps its price'); scroll_to('^Heavily Played, '); see('^Heavily Played, ', 'history lists it', 5); shot('history')
sh('shell', 'input', 'swipe', '540', '700', '540', '1700', '300')
away('^See prices on TCGplayer$'); back(); tap('^Skip$'); gone('^Did you find a price', 'skip closes it'); sh('shell', 'input', 'keyevent', '3'); time.sleep(2); launch(); gone('^Did you find a price', 'does not ask twice')
# Put the database back to how 1.2 left it, then open the app again
sh('shell', 'am', 'force-stop', APP); sh('root'); time.sleep(5)
own = sh('shell', 'stat', '-c', '%U:%G', DB).strip()
print('DOWNGRADE', sh('shell', f'sqlite3 {DB} "DROP TABLE checks; PRAGMA user_version=4; PRAGMA wal_checkpoint(TRUNCATE); SELECT count(*) FROM items;" 2>&1; chown {own} {DB}*; restorecon {DB}*'))
launch(); time.sleep(4); tap('^Binder$'); see('Torracat', 'collection survives the update'); tap('Torracat'); see(r'^\$1\.10$', 'price survives the update'); shot('updated')
print('VERSION', sh('shell', f'sqlite3 {DB} "PRAGMA user_version; SELECT count(*) FROM items_backup_v4; SELECT count(*) FROM lots_backup_v4" 2>&1'))
log = sh('logcat', '-d'); open('smoke/log.txt', 'w').write(log)
bad = [l for l in log.splitlines() if re.search(r'FATAL EXCEPTION|ReactNativeJS.*rror', l)]
print('CRASH LINES', len(bad)); print('\n'.join(bad[:30])); print('FAILS', fails); sys.exit(1 if fails or bad else 0)
