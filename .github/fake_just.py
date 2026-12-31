# Stands in for JustTCG on the test machine, with made-up prices in its documented format. Any other key is passed to the real service.
import json, threading, urllib.request, urllib.error, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
KEY = 'tcg_testkey1234567890'; seen = []; used = [6]
V = lambda c, p, price, **k: dict(condition=c, printing=p, language='English', price=price, lastUpdated=1798500000, priceStatus='current' if price else 'expired', lastKnownPrice=price or 1.25, **k)
# Name, number, set, the set's ID and the listing. Some don't fit on purpose
LISTED = [('Beedrill', '17/102', 'Base Set', 'base-set-pokemon', '1'), ('Beedrill (Delta Species)', '1/113', 'Delta Species', 'delta-species-pokemon', '83775'), ('Beedrill (Prerelease)', '1/113', 'Delta Species', 'delta-species-pokemon', '2'),
    ('Mewtwo (Delta Species)', '024/110', 'EX Holon Phantoms', 'ex-holon-phantoms-pokemon', '3'), ('Mewtwo', '10/102', 'Base Set', 'base-set-pokemon', '4'), ('Dragonite (Delta Species)', '3/113', 'Delta Species', 'delta-species-pokemon', '5'), ('Dragonite (Delta Species)', '3/113', 'Delta Species', 'delta-species-pokemon', '6')]
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self): self.do_GET(json.loads(self.rfile.read(int(self.headers['Content-Length']))))
    def do_GET(self, items=None):
        key = self.headers.get('x-api-key') or ''; u = urllib.parse.urlparse(self.path); q = dict(urllib.parse.parse_qsl(u.query))
        if key != KEY:
            r = urllib.request.Request('https://api.justtcg.com' + self.path, headers={'x-api-key': key, 'Accept': 'application/json', 'User-Agent': 'okhttp/4.12.0'})
            try: x = urllib.request.urlopen(r, timeout=12); code, body = x.status, x.read()
            except urllib.error.HTTPError as e: code, body = e.code, e.read()
            except Exception as e: code, body = 599, str(e).encode()
            seen.append(('real', u.path, code)); print('REAL JUSTTCG', u.path, code, body[:300], flush=True)
        else:
            used[0] += 1; data = []; code = 200
            if u.path == '/v1/cards':
                only = q.get('condition'); all_ = {'Near Mint': 1, 'Lightly Played': .8, 'Moderately Played': .6, 'Heavily Played': .4, 'Damaged': .2}
                found = [x for x in LISTED if q['q'].lower() in x[0].lower() and q.get('set') in (None, x[3])] if 'q' in q else None
                ids = [x[4] for x in found] if found is not None else [i['tcgplayerId'] for i in items] if items is not None else [q['tcgplayerId']]
                data = [dict(name='Test', tcgplayerId=i, variants=[v for c, m in all_.items() if only in (None, c) for v in (V(c, 'Normal', round(4.31 * m, 2)), V(c, 'Holofoil', round(101.5 * m, 2)), V(c, 'Reverse Holofoil', None if c == 'Lightly Played' else round(2.2 * m, 2)))]) for i in ids]
                for d, x in zip(data, found or []): d.update(name=x[0], number=x[1], set_name=x[2])
            body = json.dumps(dict(data=data, _metadata=dict(apiPlan='Free', apiDailyRequestsRemaining=100 - used[0], apiRequestsRemaining=1000 - used[0]))).encode(); seen.append(('fake', u.path, q)); print('FAKE', u.path, q, items or '', flush=True)
        self.send_response(code); self.send_header('Content-Type', 'application/json'); self.end_headers(); self.wfile.write(body)
def serve(): s = ThreadingHTTPServer(('0.0.0.0', 8099), H); threading.Thread(target=s.serve_forever, daemon=True).start()
