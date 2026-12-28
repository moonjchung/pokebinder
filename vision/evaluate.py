"""Builds fingerprints.bin from the pictures and measures how well simulated camera shots are recognised."""
import glob, json, multiprocessing as mp, os, sys, time, urllib.parse, cv2, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import pbv
os.makedirs('results', exist_ok=True); files = [(l, f) for l, n in ((0, 'en'), (1, 'ja')) for f in sorted(glob.glob(f'pics/{n}/*.webp'))]
cid = lambda f: urllib.parse.unquote(os.path.basename(f)[:-5])
def fp(x):
    im = cv2.imread(x[1]); return None if im is None or min(im.shape[:2]) < 100 else (x[0], cid(x[1]), pbv.fingerprint(im))
def look(im, r):
    """What a phone camera and foil do to a card's colours."""
    im = im.astype(np.float32) / 255; h, w = im.shape[:2]; im = np.clip(im, 0, 1) ** r.uniform(.7, 1.45); im = (im - .5) * r.uniform(.7, 1.15) + .5 + r.uniform(-.06, .08)
    if r.random() < .5:
        y, x = np.mgrid[:h, :w]; p = (x * np.cos(r.uniform(0, 3)) + y * np.sin(r.uniform(0, 3))) / r.uniform(18, 70); foil = np.stack([np.sin(p + k * 2.1) for k in range(3)], -1); im = im + foil * r.uniform(.04, .16)
    return (np.clip(im, 0, 1) * 255).astype(np.uint8)
CASES = dict(easy={}, normal=dict(size=.5, tilt=.1, spin=10, blur=1, move=3), far=dict(size=.3, spin=10, blur=.8), very_far=dict(size=.22, spin=5, blur=.6), tilt=dict(size=.5, tilt=.25, spin=20, blur=1), move=dict(size=.5, move=17, spin=8), glare=dict(size=.5, glare=.8, spin=8, blur=1), dark=dict(size=.5, dark=.35, spin=8, blur=1, noise=7), sleeve=dict(size=.5, cover=True, spin=8, blur=1, glare=.4), white=dict(size=.5, kind='white', spin=8, blur=1), rough=dict(size=.4, tilt=.17, spin=15, blur=1.6, move=8, glare=.5))
def trial(a):
    case, k, i = a; r = np.random.default_rng(k * 1000003 + hash(case) % 9973 if False else k * 7919 + list(CASES).index(case)); l, f = files[i]; im = cv2.imread(f)
    if im is None: return None
    im, _ = pbv.shoot(look(im, r), r, **CASES[case]); t = time.time(); n, q, idx, d = pbv.scan(im, l); return dict(case=case, lang=l, id=cid(f), ms=(time.time() - t) * 1000, hits=[[ROWS[j][1], round(float(x), 4)] for j, x in zip(idx, d)])
def empty(k):
    r = np.random.default_rng(k + 5); im = np.clip(pbv.background(r, 720, 1280, ['plain', 'wood', 'white', 'mess'][k % 4]), 0, 255).astype(np.uint8); n, q, idx, d = pbv.scan(im, k % 2); return dict(case='empty', id='', lang=k % 2, ms=0, hits=[[ROWS[j][1], round(float(x), 4)] for j, x in zip(idx, d)])
if __name__ == '__main__':
    mp.set_start_method('fork')
    with mp.Pool() as p: ROWS = [x for x in p.imap(fp, files, 64) if x]
    b = pbv.pack(ROWS); open('results/fingerprints.bin', 'wb').write(b); pbv.load(b); print(len(files), 'pictures,', len(ROWS), 'fingerprints,', len(b), 'bytes', flush=True)
    r = np.random.default_rng(3); N = int(os.environ.get('N', 300)); jobs = [(c, k, int(r.integers(len(files)))) for c in CASES for k in range(N)]
    with mp.Pool() as p: out = [x for x in p.imap_unordered(trial, jobs, 8) if x] + p.map(empty, range(400), 8)
    json.dump(out, open('results/trials.json', 'w'))
    for c in list(CASES) + ['empty']:
        o = [x for x in out if x['case'] == c]; first = sum(bool(x['hits']) and x['hits'][0][0] == x['id'] for x in o); near = sum(any(h[0] == x['id'] and h[1] < x['hits'][0][1] + .05 for h in x['hits']) for x in o); print(f"{c:9s} n {len(o)} first {first / len(o):.3f} offered {near / len(o):.3f} ms {np.median([x['ms'] for x in o]):.0f} best {np.median([x['hits'][0][1] if x['hits'] else 1 for x in o]):.3f}")
# run 3
