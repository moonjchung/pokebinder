"""One-time, slow download of small card pictures, used only to compute fingerprints. Resumes where it stopped."""
import os, sqlite3, sys, threading, time, urllib.error, urllib.parse, urllib.request, urllib.robotparser
from concurrent.futures import ThreadPoolExecutor
UA = 'PokeBinder-fingerprints/1.0 (+https://github.com/moonjchung/pokebinder)'
HOST = 'https://assets.tcgdex.net'
out, budget, t0 = 'pics', float(os.environ.get('MINUTES', 330)) * 60, time.time()
rp = urllib.robotparser.RobotFileParser()
try:
    rp.parse(urllib.request.urlopen(urllib.request.Request(HOST + '/robots.txt', headers={'User-Agent': UA}), timeout=20).read().decode('utf8', 'replace').splitlines())
except urllib.error.HTTPError as e:
    print('robots.txt answers', e.code); rp.parse([])
if not rp.can_fetch(UA, HOST + '/en/swsh/swsh3/136/low.webp'): sys.exit('robots.txt does not allow this. Stopping.')
rows = sqlite3.connect('assets/catalog.db').execute("select c.lang,c.id,s.serieId,c.setId,c.num from cards c join sets s on s.lang=c.lang and s.id=c.setId where s.serieId is not null").fetchall()
lock, nxt, n = threading.Lock(), [0.0], {'ok': 0, 'have': 0, 'none': 0, 'fail': 0}
def turn():
    with lock:
        at = max(time.time(), nxt[0]); nxt[0] = at + 0.1  # at most 10 a second
    time.sleep(max(0, at - time.time()))
def get(r):
    lang, cid, serie, sid, num = r
    f = f'{out}/{lang}/{urllib.parse.quote(cid, safe="")}.webp'
    if os.path.exists(f): n['have'] += 1; return
    if os.path.exists(f + '.none'): n['none'] += 1; return
    if time.time() - t0 > budget: return
    for k in range(4):
        turn()
        try:
            b = urllib.request.urlopen(urllib.request.Request(f'{HOST}/{lang}/{serie}/{sid}/{urllib.parse.quote(num)}/low.webp', headers={'User-Agent': UA}), timeout=30).read()
            open(f, 'wb').write(b); n['ok'] += 1; break
        except urllib.error.HTTPError as e:
            if e.code in (403, 404): open(f + '.none', 'w').close(); n['none'] += 1; break
            time.sleep(float(e.headers.get('Retry-After') or 5 * 2 ** k))
        except Exception: time.sleep(5 * 2 ** k)
    else: n['fail'] += 1
    if sum(n.values()) % 2000 == 0: print(round(time.time() - t0), n, flush=True)
for l in ('en', 'ja'): os.makedirs(f'{out}/{l}', exist_ok=True)
with ThreadPoolExecutor(4) as ex: list(ex.map(get, rows))
print('done', len(rows), n)
