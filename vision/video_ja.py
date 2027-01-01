"""Camera video of Japanese cards: one with a stored picture, one whose name also has cards without one, and a card made up to have no picture."""
import subprocess, sys, os, urllib.request, cv2, numpy as np
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import pbv
W, H, FPS = 1920, 1080, 3; r = np.random.default_rng(4)
def get(i):
    s, n = i.split('-'); u = f'https://assets.tcgdex.net/ja/SV/{s}/{n}/high.webp'
    return cv2.imdecode(np.frombuffer(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'PokeBinder-test/1.0'}), timeout=60).read(), np.uint8), 1)
def unknown(base):
    """The frame of a stored card with another drawing, name and number, like a card from a set without pictures."""
    h, w = base.shape[:2]; im = base.copy(); a = im[int(h * .125):int(h * .47), int(w * .08):int(w * .92)]; hh, ww = a.shape[:2]
    y, x = np.mgrid[:hh, :ww]; a[:] = np.stack([110 + 60 * np.sin(x / 60), 60 + y * 60 / hh, 90 + 50 * np.cos(y / 45)], -1).astype(np.uint8); cv2.circle(a, (ww // 2, hh // 2), hh // 3, (40, 20, 30), -1); cv2.circle(a, (ww // 2 - 30, hh // 2 - 10), 17, (245, 245, 245), -1); cv2.circle(a, (ww // 2 + 30, hh // 2 - 10), 17, (245, 245, 245), -1)
    p = Image.fromarray(im[..., ::-1]); d = ImageDraw.Draw(p); f = lambda s: ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', s)
    d.rectangle((w * .2, h * .035, w * .66, h * .105), fill=(28, 58, 66)); d.text((w * .22, h * .036), 'ゴース', font=f(int(h * .045)), fill='white')
    d.rectangle((w * .04, h * .925, w * .42, h * .96), fill=(28, 40, 46)); d.text((w * .06, h * .926), 'M3  047/080 C', font=f(int(h * .021)), fill='white'); return np.array(p)[..., ::-1].copy()
cards = [get(sys.argv[1]), get('SV5K-045'), unknown(get('SV5K-046'))]; os.makedirs('smoke', exist_ok=True); cv2.imwrite('smoke/cards.png', np.hstack([cv2.resize(c, (420, 586)) for c in cards]))
b = open('assets/fingerprints.bin', 'rb').read(); pbv.load(b); ids = []; o = 8
for _ in range(int.from_bytes(b[4:8], 'little')): k = b[o + 1]; ids.append(b[o + 2:o + 2 + k].decode()); o += 66 + k
ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-qp', '14', '-pix_fmt', 'yuv420p', 'cards.mp4'], stdin=subprocess.PIPE)
base = np.clip(pbv.background(r, W + 80, H + 80, 'wood'), 0, 255).astype(np.uint8)[40:-40, 40:-40]; SHARE = float(os.environ.get('SHARE', .47))
def put(im): ff.stdin.write(np.clip(im.astype(np.float32) + r.standard_normal(im.shape) * 2, 0, 255).astype(np.uint8).tobytes())
for n, card in enumerate(cards):
    if str(n) != os.environ.get('ONLY', str(n)): continue
    for _ in range(FPS * 2): put(base)
    h, w = card.shape[:2]; size = SHARE * H; cx, cy = W * float(os.environ.get('AT', .156)), H * .5
    for k in range(FPS * 460):
        t = k / FPS; a = np.radians(2 * np.sin(t * .8)); q = np.array([[-1, -88 / 63], [1, -88 / 63], [1, 88 / 63], [-1, 88 / 63]]) * size / 2; q[:2] *= .98; q = q @ np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]]) + [cx + 8 * np.sin(t), cy + 8 * np.cos(t * .7)]
        M = cv2.getPerspectiveTransform(np.float32([[0, 0], [w, 0], [w, h], [0, h]]), np.float32(q)); m = cv2.warpPerspective(np.full((h, w), 255, np.uint8), M, (W, H))[..., None] / 255.; im = base * (1 - m) + cv2.warpPerspective(card, M, (W, H), flags=cv2.INTER_AREA) * m
        if k == 20: _, _, i, d = pbv.scan(np.clip(im, 0, 255).astype(np.uint8)[:, max(0, int(cx) - 304):int(cx) + 304].copy(), 1); print(n, [(ids[a], round(float(b), 3)) for a, b in zip(i, d)][:5])
        put(im)
ff.stdin.close(); ff.wait()
