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
        for x in ('webp', 'png', 'jpg'):
            try: b = get(r['symbol'] + '.' + x)
            except Exception as e: err = str(e); continue
            im = Image.open(io.BytesIO(b)).convert('RGBA'); box = im.getchannel('A').point(lambda v: 255 * (v > 40)).getbbox(); sizes.append(len(b)); r.update(ext=x, size=im.size, box=box); pics.append((r['symbol'], r['id'], im.crop(box), r)); break
        else: bad.append((r['id'], err))
print(len(pics), 'pictures', 'bad', bad, 'total KB', sum(sizes) // 1024, 'largest', max(sizes)); json.dump(rep, open('out/symbols.json', 'w'), ensure_ascii=False)
from collections import Counter; print(Counter(p[3]['ext'] for p in pics)); print('cards with a picture', sum(r['cards'] for r in rep['en'] if r.get('ext')), 'en', sum(r['cards'] for r in rep['ja'] if r.get('ext')), 'ja')
S = 3; cols = 14; W = 46 * S; sheet = Image.new('RGB', (cols * W, (len(pics) // cols + 1) * 40 * S), (60, 66, 44)); d = ImageDraw.Draw(sheet); D = 24 * S
for n, (_, i, im, r) in enumerate(pics):
    a = im.width / im.height; h = 17 if a <= 1.25 else 15; w = h * a
    if w > 30: w, h = 30, 30 / a
    if a <= 1.25: k = min(17 / w, 17 / h); w, h = w * k, h * k
    P = 24 if a <= 1.25 else w + 9; x, y = n % cols * W + (W - P * S) // 2, n // cols * 40 * S + 12
    d.rounded_rectangle((x, y, x + P * S, y + D), D // 2, fill=(236, 234, 246)); im = im.resize((round(w * S), round(h * S)), Image.LANCZOS); sheet.paste(im, (round(x + (P * S - im.width) / 2), y + (D - im.height) // 2), im); d.text((x, y + D + 4), i, fill='white')
sheet.save('out/sheet.png')
