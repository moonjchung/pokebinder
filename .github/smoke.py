# camera feed test, run 2
import os, re, sys, time
from phone import *
boot()
sh('logcat', '-c'); sh('shell', 'monkey', '-p', 'app.pokebinder.local', '1'); see('Start your binder', 'opens', 90)
tap('^Scan$'); time.sleep(6)
import subprocess
film = subprocess.Popen(['adb', 'shell', 'screenrecord', '--time-limit', '75', '--size', '720x1600', '/sdcard/outline.mp4'])
end = time.time() + 90
while time.time() < end: shot('live'); time.sleep(1.2)
film.wait(60); sh('pull', '/sdcard/outline.mp4', 'smoke/outline.mp4')
see('^Review', 'cards were scanned', 5); tap('^Review'); time.sleep(3); shot('review')
names = []
for _ in range(9):
    names += [a for a, d, c, b in nodes() if a]; sh('shell', 'input', 'swipe', '540', '1700', '540', '900', '400'); time.sleep(1)
print('REVIEW', sorted({a for a in names if re.search('[A-Za-z]{4}|/', a)}), flush=True)
print('COUNT', [a for a in names if re.match(r'^[0-9]+ scanned$', a)])
for w in os.environ['EXPECT'].split(','):
    if w not in names: fails.append('not in view on review: ' + w)
log = sh('logcat', '-d'); open('smoke/log.txt', 'w').write(log)
bad = [l for l in log.splitlines() if re.search(r'FATAL EXCEPTION|CardCamera|cardvision|ReactNativeJS.*rror', l)]
print('CRASH LINES', len(bad)); print('\n'.join(bad[:45])); print('FAILS', fails); sys.exit(1 if fails or any('FATAL' in b for b in bad) else 0)
