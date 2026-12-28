"""A hand-held style video of cards on a table, one after another, for the emulator's camera."""
import os, subprocess, sys, urllib.parse, cv2, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import pbv
# The emulator shows only a slice of a landscape feed, around x = 265
IDS = sys.argv[1].split(','); W, H, FPS = 1280, 720, 15; r = np.random.default_rng(2)
ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-qp', '16', '-pix_fmt', 'yuv420p', 'cards.mp4'], stdin=subprocess.PIPE)
base = np.clip(pbv.background(r, W + 80, H + 80, 'wood'), 0, 255).astype(np.uint8)
def put(im): ff.stdin.write(np.clip(im.astype(np.float32) + r.standard_normal(im.shape) * 3, 0, 255).astype(np.uint8).tobytes())
for n, c in enumerate(IDS):
    for _ in range(FPS * 4): put(base[40:-40, 40:-40])
    card = cv2.imread(f'pics/en/{urllib.parse.quote(c, safe="")}.webp'); print(c, None if card is None else card.shape); h, w = card.shape[:2]
    size = [.21, .15, .18, .21][n % 4] * W; cx, cy = [(265, 360), (300, 260), (235, 430), (265, 380)][n % 4]
    for k in range(FPS * 14):
        t = k / FPS; a = np.radians([4, -12, 9, 3][n % 4] + 3 * np.sin(t * 2)); x, y = cx + 14 * np.sin(t * 2.3), cy + 14 * np.cos(t * 1.7); z = 1 + .04 * np.sin(t * 1.3)
        q = np.array([[-1, -88 / 63], [1, -88 / 63], [1, 88 / 63], [-1, 88 / 63]]) * size / 2 * z; q[:2] *= .96; q = q @ np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]]) + [x, y]
        M = cv2.getPerspectiveTransform(np.float32([[0, 0], [w, 0], [w, h], [0, h]]), np.float32(q)); im = base[40:-40, 40:-40].copy(); m = cv2.warpPerspective(np.full((h, w), 255, np.uint8), M, (W, H))[..., None] / 255.
        put(im * (1 - m) + cv2.warpPerspective(card, M, (W, H), flags=cv2.INTER_AREA) * m)
for _ in range(FPS * 4): put(base[40:-40, 40:-40])
ff.stdin.close(); ff.wait()
