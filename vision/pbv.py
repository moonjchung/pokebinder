"""Python access to the phone's matcher, plus a camera simulator for testing it."""
import ctypes as ct, os, subprocess, cv2, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); SO = '/tmp/pbv.so'
subprocess.check_call(['g++', '-O3', '-march=native', '-std=c++17', '-shared', '-fPIC', HERE + '/capi.cpp', '-o', SO]); L = ct.CDLL(SO)
def yuv(bgr):
    h, w = bgr.shape[:2]; bgr = bgr[:h // 2 * 2, :w // 2 * 2]; c = cv2.cvtColor(bgr, cv2.COLOR_BGR2YCrCb); hc = cv2.resize(c, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)
    return [np.ascontiguousarray(a) for a in (c[..., 0], hc[..., 2], hc[..., 1])], c.shape[1], c.shape[0]
P = lambda a: a.ctypes.data_as(ct.c_void_p)
def fingerprint(bgr): p, w, h = yuv(bgr); o = np.zeros(64, np.uint8); L.pb_print(*map(P, p), w, h, P(o)); return o.tobytes()
def load(b): return L.pb_load(b, ct.c_long(len(b)))
def scan(bgr, lang=0): p, w, h = yuv(bgr); q = np.zeros(8, np.float32); i = np.zeros(12, np.int32); d = np.zeros(12, np.float32); n = L.pb_scan(*map(P, p), w, h, lang, P(q), P(i), P(d)); return n, q.reshape(4, 2), i[:max(n, 0)], d[:max(n, 0)]
def find(bgr): p, w, h = yuv(bgr); q = np.zeros(160, np.float32); n = L.pb_find(*map(P, p), w, h, P(q)); return q.reshape(20, 4, 2)[:n]
def pack(rows): return b'PBF1' + len(rows).to_bytes(4, 'little') + b''.join(bytes([l, len(i.encode())]) + i.encode() + f for l, i, f in rows)
def background(r, W, H, kind):
    if kind == 'plain': im = np.full((H, W, 3), r.integers(20, 235, 3), np.float32)
    elif kind == 'white': im = np.full((H, W, 3), 225, np.float32)
    elif kind == 'wood':
        a = r.standard_normal((1, W // 6 + 1)).cumsum(); a = cv2.resize(((a - a.min()) / (np.ptp(a) + 1e-6)).astype(np.float32).reshape(1, -1), (W, 1)); im = a[..., None] * np.array([30, 50, 70]) + np.array([50, 85, 130]); im = np.repeat(im, H, 0).astype(np.float32)
    else:
        im = np.full((H, W, 3), r.integers(60, 200, 3), np.float32)
        for _ in range(14): p = (int(r.integers(0, W)), int(r.integers(0, H))); q = (int(r.integers(0, W)), int(r.integers(0, H))); c = r.integers(0, 255, 3).tolist(); (cv2.rectangle if r.random() < .5 else cv2.line)(im, p, q, c, int(r.integers(1, 8)))
    return im + cv2.resize(r.standard_normal((H // 90 + 2, W // 90 + 2)).astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC)[..., None] * 9
def shoot(card, r, size=.6, tilt=0., spin=0., blur=0., move=0., glare=0., dark=1., noise=4., kind=None, W=720, H=1280, off=.5, cover=False):
    """Photographs a card. size is the card's width as a share of the frame."""
    h, w = card.shape[:2]; s = W * size / w * 1.; cw, ch = W * size, W * size * 88 / 63
    big = cv2.resize(card, (int(cw) + 1, int(ch) + 1), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC); m = np.zeros(big.shape[:2], np.uint8); R = int(cw * .045); hh, ww = m.shape
    cv2.rectangle(m, (R, 0), (ww - R - 1, hh - 1), 255, -1); cv2.rectangle(m, (0, R), (ww - 1, hh - R - 1), 255, -1); [cv2.circle(m, c, R, 255, -1) for c in ((R, R), (ww - R - 1, R), (R, hh - R - 1), (ww - R - 1, hh - R - 1))]
    a = np.radians(r.uniform(-spin, spin)); c = np.array([[-cw, -ch], [cw, -ch], [cw, ch], [-cw, ch]]) / 2; tx, ty = r.uniform(-tilt, tilt, 2); z = 1 + (c[:, 0] / cw * tx + c[:, 1] / ch * ty); c = c / z[:, None]; c = c @ np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]])
    lo, hi = c.min(0), c.max(0); free = np.maximum(np.array([W, H]) - (hi - lo) - 16, 0); c = c - lo + 8 + free * (.5 + r.uniform(-off, off, 2)); H3 = cv2.getPerspectiveTransform(np.float32([[0, 0], [ww, 0], [ww, hh], [0, hh]]), np.float32(c))
    im = background(r, W, H, kind or r.choice(['plain', 'wood', 'white', 'mess'])); sh = cv2.GaussianBlur(cv2.warpPerspective(m, H3, (W, H)), (0, 0), 7) / 255.; im *= (1 - .35 * np.roll(sh, 5, 0))[..., None]
    if cover: # clear sleeve, a little larger than the card
        k = 1.05; cc = c.mean(0); im = im * 1.; cv2.polylines(im, [np.int32((c - cc) * k + cc)], True, (235, 235, 235), 2)
    al = cv2.warpPerspective(m, H3, (W, H), flags=cv2.INTER_LINEAR)[..., None] / 255.; im = im * (1 - al) + cv2.warpPerspective(big, H3, (W, H), flags=cv2.INTER_LINEAR) * al
    if glare:
        g = np.zeros((H, W), np.float32); p = c.mean(0) + r.uniform(-.35, .35, 2) * [cw, ch]; cv2.ellipse(g, (int(p[0]), int(p[1])), (int(cw * .55 * glare), int(cw * .22 * glare)), float(r.uniform(0, 180)), 0, 360, 1, -1); im = im + cv2.GaussianBlur(g, (0, 0), cw * .05)[..., None] * 320
    if blur: im = cv2.GaussianBlur(im, (0, 0), blur)
    if move: n = int(move) | 1; k = np.zeros((n, n), np.float32); a = r.uniform(0, np.pi); [k.__setitem__((int(round(n // 2 + np.sin(a) * t)), int(round(n // 2 + np.cos(a) * t))), 1) for t in np.linspace(-(n // 2), n // 2, n * 2)]; im = cv2.filter2D(im, -1, k / k.sum())
    im = im * dark * r.uniform(.92, 1.08, 3) + r.standard_normal(im.shape) * noise
    return np.clip(im, 0, 255).astype(np.uint8), c
