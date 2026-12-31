# Collects TCGplayer's market price for every Pokémon product, English and Japanese, into one small file for the app.
# The data comes from https://tcgcsv.com, a free daily copy. It asks for one sync a day, a pause between requests, a named
# User-Agent, and no requests from people's phones. So this runs once a night and every phone downloads the result.
import json, sys, time, urllib.error, urllib.request
from datetime import datetime, timezone
from pathlib import Path
BASE = 'https://tcgcsv.com'; AGENT = 'PokeBinder-DailyPrices/1.0 (+https://github.com/moonjchung/pokebinder)'
CATEGORIES = (3, 85)  # Pokémon, Pokémon Japan
KINDS = {'Normal', 'Holofoil', 'Reverse Holofoil', '1st Edition', '1st Edition Normal', '1st Edition Holofoil', 'Unlimited', 'Unlimited Normal', 'Unlimited Holofoil'}

def get(url, tries=4):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': AGENT}), timeout=30) as r: return r.read()
        except (urllib.error.URLError, TimeoutError) as e:
            if isinstance(e, urllib.error.HTTPError) and e.code < 500 and e.code != 429 or i == tries - 1: raise
            time.sleep(5 * (i + 1))

def main(out, before):
    # Written the way every phone can read it
    at = datetime.strptime(get(f'{BASE}/last-updated.txt').decode().strip().replace('Z', '+0000'), '%Y-%m-%dT%H:%M:%S%z').astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'); print('TCGCSV updated', at, '| published', before or 'nothing')
    if at == before: return print('Nothing new')
    prices, sets, failed = {}, 0, []
    for cat in CATEGORIES:
        for g in json.loads(get(f'{BASE}/tcgplayer/{cat}/groups'))['results']:
            time.sleep(0.25); sets += 1
            try: rows = json.loads(get(f"{BASE}/tcgplayer/{cat}/{g['groupId']}/prices"))['results']
            except Exception as e: failed.append(f"{g['name']}: {e}"); continue
            for r in rows:
                m = r.get('marketPrice')
                if m and m > 0 and r.get('subTypeName') in KINDS: prices.setdefault(str(r['productId']), {})[r['subTypeName']] = round(m * 100)
    print(sets, 'sets,', len(failed), 'failed,', len(prices), 'products', failed[:10])
    # A bad night publishes nothing, so phones keep the last good file
    if len(failed) > sets * 0.03 or len(prices) < 30_000: sys.exit('Too much is missing to publish')
    o = Path(out); o.mkdir(parents=True, exist_ok=True)
    (o / 'prices.json').write_text(json.dumps({'v': 1, 'at': at, 'p': prices}, separators=(',', ':'))); (o / 'date.txt').write_text(at)
if __name__ == '__main__': main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else '')
