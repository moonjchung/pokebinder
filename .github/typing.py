# Types at full speed into the search boxes, in the app as it was and as it is now
import sys, time
from phone import *
APP = 'app.pokebinder.local'; WORDS = ['Celebi 100/113', 'Charizard ex 223/197', 'Mewtwo and Mew', 'Bounsweet 18/149']
def box(): return next(((a, b) for a, d, c, b in nodes() if c.endswith('EditText')), ('', None))
def press(b): sh('shell', 'input', 'tap', str((b[0] + b[2]) // 2), str((b[1] + b[3]) // 2)); time.sleep(1.5)
def run(apk):
    sh('uninstall', APP); print(sh('install', apk).strip()[-60:]); sh('shell', 'am', 'start', '-n', f'{APP}/.MainActivity'); see('Start your binder', 'opens', 90); good = 0; n = 0
    for w in WORDS * 3:
        sh('shell', 'am', 'force-stop', APP); sh('shell', 'am', 'start', '-n', f'{APP}/.MainActivity'); time.sleep(9); tap('^Browse$'); time.sleep(2); a, b = box()
        if not b: print('no box'); continue
        press(b); sh('shell', 'input', 'text', w.replace(' ', '%s')); time.sleep(4); got = box()[0]; n += 1; good += got == w; print('same ' if got == w else 'WRONG', repr(w), repr(got), flush=True)
    print(apk, good, 'of', n, flush=True); return good == n and n == 12
boot(); sh('logcat', '-c'); before = run('before.apk'); after = run('after.apk'); shot('typing')
tap('^Charizard|^Bounsweet'); print('BEFORE', before, 'AFTER', after); sys.exit(0 if after else 1)
