# Stands in for JustTCG on the test machine, with made-up prices in its documented format. Any other key is passed to the real service.
import json, threading, urllib.request, urllib.error, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
KEY = 'tcg_testkey1234567890'; seen = []; used = [6]
V = lambda c, p, price, **k: dict(condition=c, printing=p, language='English', price=price, lastUpdated=1798500000, priceStatus='current' if price else 'expired', lastKnownPrice=price or 1.25, **k)
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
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
                c = q.get('condition'); data = [dict(name='Test', tcgplayerId=q['tcgplayerId'], variants=[V(c, 'Normal', 4.31), V(c, 'Holofoil', 101.5), V(c, 'Reverse Holofoil', None if c == 'Lightly Played' else 2.2)])]
            body = json.dumps(dict(data=data, _metadata=dict(apiPlan='Free', apiDailyRequestsRemaining=100 - used[0], apiRequestsRemaining=1000 - used[0]))).encode(); seen.append(('fake', u.path, q)); print('FAKE', u.path, q, flush=True)
        self.send_response(code); self.send_header('Content-Type', 'application/json'); self.end_headers(); self.wfile.write(body)
def serve(): s = ThreadingHTTPServer(('0.0.0.0', 8099), H); threading.Thread(target=s.serve_forever, daemon=True).start()
