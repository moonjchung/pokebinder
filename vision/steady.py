"""How still the scan outline sits on a card: today's rectangle against the card edge, and the drawn outline before and after."""
import glob, os, sys, time, urllib.parse, ctypes as ct, cv2, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import pbv; from pbv import L, P
L.pb_steady_frame.restype = ct.c_float
def edge(bgr):
    p, w, h = pbv.yuv(bgr); q, e, d = np.zeros(8, np.float32), np.zeros(8, np.float32), np.zeros(1, np.float32); n = L.pb_edge(*map(P, p), w, h, 0, P(q), P(e), P(d)); return n, q, e, float(d[0])
def made(k):
    """A made-up card, for when the real pictures aren't here."""
    r = np.random.default_rng(k); W, H = 245, 337; im = np.full((H, W, 3), [(70, 200, 240), (200, 200, 205), (235, 225, 90)][k % 3], np.uint8); cv2.rectangle(im, (10, 10), (W - 11, H - 11), r.integers(60, 230, 3).tolist(), -1); a = cv2.resize(r.integers(0, 255, (7, 9, 3), np.uint8), (201, 130), interpolation=cv2.INTER_CUBIC); im[34:164, 22:223] = a
    for y in range(180, 310, 17): cv2.line(im, (22, y), (22 + int(r.integers(60, 195)), y), (30, 30, 30), int(r.integers(2, 6)))
    for _ in range(8): cv2.circle(im, (int(r.integers(20, 225)), int(r.integers(20, 315))), int(r.integers(6, 26)), r.integers(0, 255, 3).tolist(), -1)
    return im
def order(q, c):
    q = q.reshape(4, 2); return min((np.roll(q, k, 0) for k in range(4)), key=lambda a: np.abs(a - c).sum())
def clip(card, k, kind, n=60, W=1080, H=1920):
    """A phone held over a card: a little shake, focus and light that breathe, sensor noise."""
    r = np.random.default_rng(k); sleeve = k % 3 == 0; bg = np.clip(pbv.background(r, W, H, ['wood', 'plain', 'white', 'mess'][k % 4]), 0, 255); cw = W * r.uniform(.4, .6); h, w = card.shape[:2]; base = np.array([[-1, -88 / 63], [1, -88 / 63], [1, 88 / 63], [-1, 88 / 63]]) * cw / 2; spin = r.uniform(-8, 8); f = r.uniform(3, 8, 6)
    for i in range(n):
        t = i / 12; go = 0 if kind == 'still' else 1; a = np.radians(spin + .25 * np.sin(t * f[0]) + go * 6 * np.sin(t * .9)); z = 1 + .002 * np.sin(t * f[1]) + go * .1 * np.sin(t); m = np.array([W / 2 + 3 * np.sin(t * f[2]) + go * 160 * np.sin(t * 1.2), H / 2 + 3 * np.sin(t * f[3]) + go * 120 * np.sin(t * 1.7)])
        c = base * z @ np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]]) + m; M = cv2.getPerspectiveTransform(np.float32([[0, 0], [w, 0], [w, h], [0, h]]), np.float32(c)); im = bg.copy()
        if sleeve: cv2.polylines(im, [np.int32((c - m) * 1.045 + m)], True, (235, 235, 235), 3)
        al = cv2.warpPerspective(np.full((h, w), 255, np.uint8), M, (W, H))[..., None] / 255.; im = im * (1 - al) + cv2.warpPerspective(card, M, (W, H), flags=cv2.INTER_LINEAR) * al
        im = cv2.GaussianBlur(im, (0, 0), 1.2 + .8 * abs(np.sin(t * f[4]))) * (1 + .07 * np.sin(t * f[5])) + r.standard_normal((H, W, 1)) * 5; yield t, np.clip(im, 0, 255).astype(np.uint8), c
def rules():
    """What the outline has to do, with made-up looks: ignore one odd look, slide to the next card without twisting, fade."""
    box = lambda x, y, w, k=0: np.roll(np.array([[x, y], [x + w, y], [x + w, y + w * 88 / 63], [x, y + w * 88 / 63]], np.float32), k, 0).ravel()
    def run(looks, secs, every=6):
        L.pb_steady_reset(); out = []; looks = dict(looks); i = 0
        for n in range(int(secs * 60)):
            if n % every == 0:
                q = looks.get(max((k for k in looks if k <= i), default=0)) if i not in looks else looks[i]
                if q is not None: L.pb_steady_feed(P(np.ascontiguousarray(q[0], np.float32)), ct.c_float(n / 60), q[1])
                else: L.pb_steady_miss()
                i += 1
            o = np.zeros(8, np.float32); out.append((L.pb_steady_frame(ct.c_float(n / 60), P(o)), o))
        return out
    a, b = box(60, 80, 150), box(230, 300, 120, 2); ok = lambda name, good: (print(('ok   ' if good else 'FAIL ') + name), good)[1]; r = []
    o = run({0: (a, 0), 10: (box(50, 66, 170), 0), 11: (a, 0)}, 3); r.append(ok('one odd size is ignored', max(np.abs(x - o[50][1]).max() for v, x in o[50:]) < .05))
    o = run({0: (a, 0), 10: (box(230, 300, 120), 0), 11: (a, 0)}, 3); r.append(ok('one look elsewhere is ignored', max(np.abs(x - o[50][1]).max() for v, x in o[50:]) < .05))
    for sure in (0, 1):
        o = run({0: (a, 0), 10: (b, sure)}, 3); s = [np.abs(y[1] - x[1]).max() for x, y in zip(o[30:], o[31:])]; q = [x.reshape(4, 2) for v, x in o[30:]]
        r.append(ok(f'slides to the next card (sure {sure}): biggest step {max(s):.0f} dp, there after {next(i for i, x in enumerate(q) if np.abs(x - box(230, 300, 120).reshape(4, 2)).max() < 3) / 60 - .5:.2f} s', max(s) < 40 and np.abs(q[-1] - box(230, 300, 120).reshape(4, 2)).max() < 1))
        r.append(ok('  never twists or shrinks on the way', all(np.hypot(*(x[1] - x[0])) > 115 and x[1][0] > x[0][0] and x[2][1] > x[1][1] for x in q)))
        r.append(ok('  never overshoots', max(x[:, 0].max() for x in q) < 351))
    o = run({0: (a, 0), 10: None}, 3); v = [x[0] for x in o]; r.append(ok('fades in and out without blinking', v[0] < .3 and max(np.abs(np.diff(v))) < .2 and v[70] == 1 and v[-1] == 0))
    o = run({0: (a, 0), 10: None, 13: (a, 0)}, 3); r.append(ok('stays through a short loss', min(x[0] for x in o[30:]) == 1))
    o = run({0: (a, 0), 3: (b, 0)}, 7, 54); r.append(ok('a slow phone, 0.9 s for each look: no blinking, and it still goes to the next card', min(x[0] for x in o[30:]) == 1 and np.abs(o[-1][1].reshape(4, 2) - box(230, 300, 120).reshape(4, 2)).max() < 1))
    return all(r)
DP = 411 / 1080  # camera pixels to screen units on a common phone
if __name__ == '__main__':
    good = rules()
    files = sorted(glob.glob('pics/en/*.webp')); r = np.random.default_rng(1); N = int(os.environ.get('N', 12)); os.makedirs('results', exist_ok=True)
    if files:
        rows = [(0, urllib.parse.unquote(os.path.basename(f)[:-5]), pbv.fingerprint(cv2.imread(f))) for f in files[::3]]; pick = [cv2.imread(f) for f in r.choice(files[::3], N, False)]
    else: pick = [made(k) for k in range(N)]; rows = [(0, str(k), pbv.fingerprint(made(k))) for k in range(400)]
    pbv.load(pbv.pack(rows)); print(len(rows), 'cards known,', 'real pictures' if files else 'made-up cards', flush=True); bad = 0
    for kind in ('still', 'moving'):
        A = {k: [] for k in ('rect off', 'edge off', 'rect size', 'edge size', 'old jump', 'new jump', 'old off', 'new off', 'ms', 'new still')}
        for k, card in enumerate(pick):
            L.pb_steady_reset(); old = None; po = pn = None; R, E = [], []
            for t, im, c in clip(card, k + 7, kind):
                s = time.time(); n, q, e, d = edge(im); A['ms'].append((time.time() - s) * 1000); cw = np.hypot(*(c[1] - c[0])); size = lambda x: np.hypot(x[2] - x[0], x[3] - x[1]) / cw * 100
                if n > 0 and d < .25:
                    A['rect off'].append(np.abs(order(q, c) - c).max() / cw * 100); A['edge off'].append(np.abs(order(e, c) - c).max() / cw * 100); q, e = order(q, c).ravel(), order(e, c).ravel(); R.append(size(q)); E.append(size(e))
                    x = q * DP; old = x if old is None or np.abs(old - x).max() >= 70 else old * .35 + x * .65; L.pb_steady_feed(P((e * DP).astype(np.float32)), ct.c_float(t), 0)
                else: L.pb_steady_miss()
                o = np.zeros(8, np.float32)
                for j in range(5):
                    v = L.pb_steady_frame(ct.c_float(t + (j + 1) / 60), P(o))
                    if pn is not None and v > .9 and t > .8: A['new jump'].append(np.abs(o - pn).max()); A['new still'].append(np.abs(o - pn).max() < .05)
                    pn = o.copy()
                if old is not None and t > .8 and v > .5:
                    if po is not None: A['old jump'].append(np.abs(old - po).max())
                    A['old off'].append(np.abs(old.reshape(4, 2) - c * DP).max()); A['new off'].append(np.abs(o.reshape(4, 2) - c * DP).max())
                po = None if old is None else old.copy()
            A['rect size'].append(np.std(R) if len(R) > 5 else np.nan); A['edge size'].append(np.std(E) if len(E) > 5 else np.nan)
        p = lambda k, f: f(A[k]) if A[k] else float('nan')
        print(f"{kind}: rectangle off by {p('rect off', np.median):.1f}% of the card (95th {np.percentile(A['rect off'], 95):.1f}%), size wobble {p('rect size', np.nanmean):.2f}% | card edge off by {p('edge off', np.median):.1f}% (95th {np.percentile(A['edge off'], 95):.1f}%), size wobble {p('edge size', np.nanmean):.2f}% | {np.median(A['ms']):.0f} ms")
        print(f"   drawn before: biggest step {p('old jump', np.max):.1f}, usual {p('old jump', np.mean):.2f}, off the card by {p('old off', np.mean):.1f} | after: biggest step {p('new jump', np.max):.1f}, usual {p('new jump', np.mean):.2f}, off the card by {p('new off', np.mean):.1f} (worst {p('new off', np.max):.0f}), completely still {p('new still', np.mean) * 100:.0f}% of the time", flush=True)
    sys.exit(0 if good else 1)
