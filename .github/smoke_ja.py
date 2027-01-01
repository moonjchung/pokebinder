# One Japanese card lying in front of the camera. It must end up on the scan list once, and nothing else
import re, sys, time
from phone import *
NO = sys.argv[1]
def back(): sh('shell', 'input', 'keyevent', '4'); time.sleep(1.5)
def words(): return [a or d for a, d, c, b in nodes() if a or d]
boot(); sh('logcat', '-c'); sh('shell', 'monkey', '-p', 'app.pokebinder.local', '1'); see('Start your binder', 'opens', 90)
tap('^Browse$'); tap('^Card language: English'); time.sleep(2); shot('browse'); tap('^Scan$'); end = time.time() + 330; asked = 0
while time.time() < end:
    w = words()
    if any('Which one is it' in x for x in w): asked += 1; print('ASKED', [x for x in w if re.search('[0-9]/[0-9]', x)][::2], flush=True); shot('asked'); back()
    time.sleep(12); shot('live')
for _ in range(3):
    if not any('Which one is it' in x for x in words()): break
    back()
sh('shell', 'input', 'tap', '540', '2067'); time.sleep(4); shot('review'); w = words(); print('REVIEW', w[:40])
ok = any(NO in x for x in w) and any(x == '1 scanned' for x in w); print('OK ' if ok else 'FAIL', 'only', NO, 'scanned'); ok or fails.append(NO)
log = sh('logcat', '-d'); open('smoke/log.txt', 'w').write(log); print('\n'.join(l for l in log.splitlines() if 'CardCamera: read' in l)[:6000]); bad = [l for l in log.splitlines() if re.search('FATAL EXCEPTION|ReactNativeJS.*rror', l) and 'UiAutomation' not in l]
print('CRASH LINES', len(bad), bad[:5]); print('FAILS', fails); sys.exit(1 if fails or bad else 0)
