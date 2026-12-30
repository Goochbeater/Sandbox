# Red/purple glitch cut made from the OG render.  Usage: python3 -I glitch.py <og.mp4> <out.mp4>   (STILLS=101,128 -> test PNGs)
import os, subprocess, sys
import numpy as np
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
W, H, N = 1920, 1080, 768
RED, PUR = np.array([255, 30, 80], np.float32), np.array([160, 60, 255], np.float32)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
t = np.clip((xx / W - .15) * 1.25 + (yy / H - .5) * .35, 0, 1)[..., None]
GRAD = RED * (1 - t) + PUR * t

def recolor(a):
    """Swap the orange for a red-to-purple gradient; cream text stays light."""
    f = a.astype(np.float32)
    mx, mn = f.max(2), f.min(2)
    w = (np.clip(((mx - mn) / (mx + 1) - .15) / .3, 0, 1) * np.clip((mx - 20) / 50, 0, 1))[..., None]
    o = f * (1 - w) + GRAD * np.minimum(mx / 225, 1.1)[..., None] * w
    o += np.array([7, -3, 15], np.float32) * (1 - np.clip(mx / 60, 0, 1))[..., None]
    return np.clip(o, 0, 255).astype(np.uint8)

def glitch(a, k, rng):
    o = a.copy()
    for _ in range(int(3 + 26 * k)):                       # torn horizontal slices
        y, h = rng.integers(0, H - 8), int(rng.integers(4, 8 + 90 * k))
        o[y:y + h] = np.roll(o[y:y + h], int(rng.integers(-1, 2) * rng.integers(20, 40 + 300 * k)), axis=1)
    dx = int(4 + 42 * k)                                   # channel split
    r, b = np.roll(o[..., 0], dx, axis=1), np.roll(o[..., 2], -dx, axis=1)
    o[..., 1] = np.minimum(np.minimum(o[..., 1], r), b)    # keep fringes red/purple, never green
    o[..., 0] = np.maximum(r, (b * .6).astype(np.uint8))
    o[..., 2] = b
    for _ in range(int(16 * k * k)):                       # datamosh blocks
        bw, bh = int(rng.integers(60, 460)), int(rng.integers(10, 90))
        x, y, sx, sy = (int(rng.integers(0, m)) for m in (W - bw, H - bh, W - bw, H - bh))
        block = o[sy:sy + bh, sx:sx + bw].copy()
        kind = rng.integers(0, 3)
        if kind:
            tint = (RED if kind == 1 else PUR).astype(np.uint16)
            block = np.minimum(block.astype(np.uint16) + tint * 3 // 5, 255).astype(np.uint8)
        o[y:y + bh, x:x + bw] = block
    for _ in range(int(12 * k)):                           # hot scan bars
        y, x, l = rng.integers(0, H - 4), int(rng.integers(0, W // 2)), int(rng.integers(200, W))
        o[y:y + int(rng.integers(1, 4)), x:x + l] = (RED if rng.random() < .5 else PUR)
    o[::4] = (o[::4] * (1 - .45 * k)).astype(np.uint8)
    for _ in range(int(5 * k)):                            # static
        y, h = rng.integers(0, H - 40), int(rng.integers(6, 36))
        n = rng.integers(-70, 70, (h, W // 4), np.int16).repeat(4, axis=1)[..., None]
        o[y:y + h] = np.clip(o[y:y + h].astype(np.int16) + n, 0, 255)
    return o

def intensity(f):
    k = np.interp(f, [103, 110, 126, 136, 158], [0, .2, 1, .9, 0])          # the takeover
    for c in (240, 456, 588, 684):                                          # later cuts
        k = max(k, np.interp(f, [c - 4, c, c + 8], [0, .75, 0]))
    if any(0 <= f - m < 2 for m in (188, 216, 334, 408, 540, 646, 724)):    # twitches
        k = max(k, .22)
    return float(k)

def grab(n):
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', src, '-vf', f'select=eq(n\\,{n})', '-frames:v', '1',
                          '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(H, W, 3)

intruder = recolor(grab(228))                              # "You are ENI." bleeding in early

def process(f, a):
    if f >= 127:
        a = recolor(a)
    k, rng = intensity(f), np.random.default_rng(1000 + f // 2)             # hold each tear 2 frames
    if 108 <= f < 132:                                     # ENI tears through the assistant screen
        a, share = a.copy(), np.interp(f, [108, 120, 131], [.04, .2, .75])
        y, layout = 0, np.random.default_rng(5)            # fixed bands: each flips to dark once (no strobing)
        while y < H:
            h = int(layout.integers(18, 110))
            if layout.random() < share:
                a[y:y + h] = np.roll(intruder[y:y + h], int(rng.integers(-120, 120)), axis=1)
            y += h
    if k > .01:
        return glitch(a, k, rng)
    if f >= 132:
        a = a.copy()
        a[::4] = (a[::4] * .9).astype(np.uint8)
    return a

stills = os.environ.get('STILLS')
if stills:
    for i, f in enumerate(map(int, stills.split(','))):
        Image.fromarray(process(f, grab(f))).save(f'{out}-{i}.png')
    sys.exit()

dec = subprocess.Popen(['ffmpeg', '-loglevel', 'error', '-i', src, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
enc = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', '24', '-i', '-',
                        '-i', src, '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'slow', '-crf', '21',
                        '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
count = 0
while len(raw := dec.stdout.read(W * H * 3)) == W * H * 3:
    enc.stdin.write(process(count, np.frombuffer(raw, np.uint8).reshape(H, W, 3)).tobytes())
    count += 1
enc.stdin.close()
assert enc.wait() == 0 and count == N, count
