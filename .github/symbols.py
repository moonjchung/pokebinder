"""Which sets have a symbol on TCGdex, and what they look like small on a light circle."""
import io, json, os, time, urllib.request, sqlite3
from PIL import Image, ImageDraw
UA = {'User-Agent': 'PokeBinder/1.0 (+https://github.com/moonjchung/pokebinder)'}; os.makedirs('out', exist_ok=True)
def get(u): time.sleep(.12); return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30).read()
db = sqlite3.connect('assets/catalog.db'); rep = {}
for l in ('en', 'ja'):
    live = {s['id']: s.get('symbol') for s in json.loads(get(f'https://api.tcgdex.net/v2/{l}/sets'))}; ours = db.execute('select id, serieId, name, n from sets where lang=?', (l,)).fetchall()
    built = lambda i, s: f'https://assets.tcgdex.net/univ/{s}/{i}/symbol'
    rows = [dict(id=i, serie=s, name=n, cards=c, symbol=live.get(i), same=live.get(i) == built(i, s), known=i in live) for i, s, n, c in ours]; rep[l] = rows
    w = [r for r in rows if r['symbol']]; print(l, len(rows), 'sets', len(w), 'with a symbol', sum(r['same'] for r in rows), 'at the expected address', sum(r['cards'] for r in w), 'of', sum(r['cards'] for r in rows), 'cards')
    print('  other address', [(r['id'], r['symbol']) for r in w if not r['same']][:12]); print('  without', [r['id'] for r in rows if not r['symbol']][:80])
pics = []; bad = []; sizes = []
for l in ('en', 'ja'):
    for r in rep[l]:
        if not r['symbol'] or any(p[0] == r['symbol'] for p in pics): continue
        try: b = get(r['symbol'] + '.webp'); im = Image.open(io.BytesIO(b)).convert('RGBA'); sizes.append(len(b)); pics.append((r['symbol'], r['id'], im)); r['size'] = im.size; r['box'] = im.getchannel('A').getbbox()
        except Exception as e: bad.append((r['id'], str(e)))
print(len(pics), 'pictures', 'bad', bad, 'total KB', sum(sizes) // 1024, 'largest', max(sizes)); json.dump(rep, open('out/symbols.json', 'w'), ensure_ascii=False)
S = 3; D = 24 * S; I = 17 * S; cols = 16; sheet = Image.new('RGB', (cols * (D + 40), (len(pics) // cols + 1) * (D + 44)), (60, 66, 44)); d = ImageDraw.Draw(sheet)
for n, (_, i, im) in enumerate(pics):
    x, y = n % cols * (D + 40) + 20, n // cols * (D + 44) + 10; d.ellipse((x, y, x + D, y + D), fill=(236, 234, 246)); im = im.copy(); im.thumbnail((I, I), Image.LANCZOS); sheet.paste(im, (x + (D - im.width) // 2, y + (D - im.height) // 2), im); d.text((x, y + D + 4), i, fill='white')
sheet.save('out/sheet.png'); os.makedirs('out/pics', exist_ok=True); [im.save(f'out/pics/{i}.png') for _, i, im in pics]
