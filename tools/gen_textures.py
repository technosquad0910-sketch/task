#!/usr/bin/env python3
"""Procedural, seamlessly tileable textures + particle sprites for Legends of Eternity.

All textures are built from periodic primitives (wrapped value noise lattices,
FFT-filtered noise, toroidal Voronoi, wrap-around stroke drawing) so that the
left/right and top/bottom edges match. Deterministic (fixed seeds).

Usage: python3 tools/gen_textures.py
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "textures")
S = 512


# ----------------------------------------------------------------------------
# periodic noise primitives
# ----------------------------------------------------------------------------
def smooth(t):
    return t * t * t * (t * (t * 6 - 15) + 10)


def value_noise(rng, size, px, py=None):
    """Periodic value noise with lattice period px (x) and py (y); size % p == 0."""
    py = py or px
    grid = rng.random((py, px))
    xs = np.arange(size) * px / size
    ys = np.arange(size) * py / size
    x0 = np.floor(xs).astype(int)
    y0 = np.floor(ys).astype(int)
    fx = smooth(xs - x0)[None, :]
    fy = smooth(ys - y0)[:, None]
    x1 = (x0 + 1) % px
    y1 = (y0 + 1) % py
    g00 = grid[np.ix_(y0, x0)]
    g10 = grid[np.ix_(y0, x1)]
    g01 = grid[np.ix_(y1, x0)]
    g11 = grid[np.ix_(y1, x1)]
    a = g00 + (g10 - g00) * fx
    b = g01 + (g11 - g01) * fx
    return a + (b - a) * fy


def fbm(rng, size=S, base=4, octaves=6, gain=0.5, aspect=(1, 1)):
    out = np.zeros((size, size))
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        p = base * 2 ** o
        if p * max(aspect) > size:
            break
        out += amp * value_noise(rng, size, p * aspect[0], p * aspect[1])
        tot += amp
        amp *= gain
    return out / tot


def ridged(rng, size=S, base=4, octaves=5, gain=0.55):
    out = np.zeros((size, size))
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        n = value_noise(rng, size, base * 2 ** o)
        out += amp * (1 - np.abs(2 * n - 1))
        tot += amp
        amp *= gain
    return out / tot


def fft_noise(rng, size=S, beta=2.0, kmin=1.0):
    """Power-law noise via FFT filtering (periodic by construction)."""
    w = rng.standard_normal((size, size))
    F = np.fft.fft2(w)
    kx = np.fft.fftfreq(size)[None, :] * size
    ky = np.fft.fftfreq(size)[:, None] * size
    k = np.sqrt(kx ** 2 + ky ** 2)
    k[0, 0] = 1
    filt = 1.0 / np.maximum(k, kmin) ** (beta / 2)
    filt[0, 0] = 0
    out = np.real(np.fft.ifft2(F * filt))
    return norm01(out)


def norm01(a):
    a = a - a.min()
    return a / (a.max() + 1e-12)


def sample_wrap(img, x, y):
    """Bilinear sample with wrap-around (img HxW or HxWxC)."""
    h, w = img.shape[:2]
    x = np.mod(x, w)
    y = np.mod(y, h)
    x0 = np.floor(x).astype(int)
    y0 = np.floor(y).astype(int)
    fx = x - x0
    fy = y - y0
    x1 = (x0 + 1) % w
    y1 = (y0 + 1) % h
    x0 %= w
    y0 %= h
    if img.ndim == 3:
        fx = fx[..., None]
        fy = fy[..., None]
    a = img[y0, x0] * (1 - fx) + img[y0, x1] * fx
    b = img[y1, x0] * (1 - fx) + img[y1, x1] * fx
    return a * (1 - fy) + b * fy


def warp(img, dx, dy, amt):
    yy, xx = np.mgrid[0:S, 0:S].astype(float)
    return sample_wrap(img, xx + amt * (dx - 0.5), yy + amt * (dy - 0.5))


def voronoi(rng, size, cells, jitter=0.8, warp_amt=0.0, wx=None, wy=None):
    """Toroidal Voronoi on a jittered grid. Returns F1, F2 distances and cell id."""
    pts = []
    step = size / cells
    for j in range(cells):
        for i in range(cells):
            pts.append(((i + 0.5 + jitter * (rng.random() - 0.5)) * step,
                        (j + 0.5 + jitter * (rng.random() - 0.5)) * step))
    pts = np.array(pts)
    yy, xx = np.mgrid[0:size, 0:size].astype(float)
    if warp_amt and wx is not None:
        xx = xx + warp_amt * (wx - 0.5)
        yy = yy + warp_amt * (wy - 0.5)
    f1 = np.full((size, size), 1e9)
    f2 = np.full((size, size), 1e9)
    cid = np.zeros((size, size), int)
    for k, (px, py) in enumerate(pts):
        dx = np.abs(xx - px) % size
        dx = np.minimum(dx, size - dx)
        dy = np.abs(yy - py) % size
        dy = np.minimum(dy, size - dy)
        d = np.sqrt(dx * dx + dy * dy)
        closer = d < f1
        f2 = np.where(closer, f1, np.minimum(f2, d))
        cid = np.where(closer, k, cid)
        f1 = np.where(closer, d, f1)
    return f1, f2, cid, len(pts)


def gradient_map(v, stops):
    """stops: list of (pos, (r,g,b)) ; v in [0,1] -> HxWx3 float 0..255"""
    v = np.clip(v, 0, 1)
    pos = np.array([s[0] for s in stops])
    cols = np.array([s[1] for s in stops], float)
    out = np.zeros(v.shape + (3,))
    for c in range(3):
        out[..., c] = np.interp(v, pos, cols[:, c])
    return out


def blur_wrap(a, radius):
    """Periodic Gaussian blur via FFT."""
    kx = np.fft.fftfreq(a.shape[1])[None, :]
    ky = np.fft.fftfreq(a.shape[0])[:, None]
    g = np.exp(-2 * (np.pi * radius) ** 2 * (kx ** 2 + ky ** 2))
    if a.ndim == 3:
        return np.stack([np.real(np.fft.ifft2(np.fft.fft2(a[..., c]) * g)) for c in range(a.shape[2])], -1)
    return np.real(np.fft.ifft2(np.fft.fft2(a) * g))


def normal_shade(h, strength=2.0, light=(-0.6, -0.7, 0.6)):
    """Lambert shading from a heightmap with periodic gradients."""
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.stack([-gx, -gy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    l = np.array(light, float)
    l /= np.linalg.norm(l)
    return np.clip(n @ (-l * np.array([1, 1, -1])), 0, 1)


def lambert(h, strength=2.0):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.stack([-gx, -gy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    l = np.array([-0.5, -0.6, 0.62])
    l /= np.linalg.norm(l)
    return np.clip(n @ l, 0, 1)


def to_img(rgb):
    return Image.fromarray(np.clip(rgb + 0.5, 0, 255).astype(np.uint8))


def draw_wrapped(draw, fn, size=S):
    """Call fn(dx, dy) at the 9 toroidal offsets so shapes crossing edges wrap."""
    for oy in (-size, 0, size):
        for ox in (-size, 0, size):
            fn(ox, oy)


# ----------------------------------------------------------------------------
# textures
# ----------------------------------------------------------------------------
def tex_grass():
    rng = np.random.default_rng(101)
    big = fbm(rng, base=2, octaves=4)
    mid = fbm(rng, base=8, octaves=4)
    base = gradient_map(0.55 * big + 0.45 * mid, [
        (0.0, (38, 110, 32)), (0.35, (62, 150, 40)), (0.65, (92, 178, 52)), (1.0, (150, 196, 70))])
    img = to_img(base)
    d = ImageDraw.Draw(img)
    tint = fbm(rng, base=4, octaves=3)
    palette = [(46, 128, 34), (70, 160, 44), (98, 186, 56), (130, 205, 70), (168, 222, 92), (36, 100, 30)]
    for _ in range(9000):
        x, y = rng.random() * S, rng.random() * S
        L = rng.uniform(8, 20)
        ang = -np.pi / 2 + rng.normal(0, 0.35)
        bend = rng.normal(0, 0.25)
        t = tint[int(y) % S, int(x) % S]
        ci = int(np.clip(t * len(palette) + rng.normal(0, 1.1), 0, len(palette) - 1))
        col = palette[ci]
        shade = rng.uniform(0.85, 1.12)
        col = tuple(int(min(255, c * shade)) for c in col)
        pts = []
        for s in np.linspace(0, 1, 5):
            a = ang + bend * s
            pts.append((x + np.cos(a) * L * s, y + np.sin(a) * L * s))
        w = rng.choice([1, 2, 2, 3])

        def blade(ox, oy, pts=pts, col=col, w=w):
            q = [(px + ox, py + oy) for px, py in pts]
            d.line(q[:3], fill=col, width=w)
            d.line(q[2:], fill=col, width=max(1, w - 1))
        draw_wrapped(d, blade)
    arr = np.asarray(img).astype(float)
    # occasional tiny flowers for a stylized fantasy look
    img2 = Image.fromarray(arr.astype(np.uint8))
    d2 = ImageDraw.Draw(img2)
    for _ in range(40):
        x, y = rng.random() * S, rng.random() * S
        col = [(255, 240, 120), (255, 255, 255), (190, 160, 255)][rng.integers(3)]

        def flower(ox, oy, x=x, y=y, col=col):
            d2.ellipse([x + ox - 2, y + oy - 2, x + ox + 2, y + oy + 2], fill=col)
        draw_wrapped(d2, flower)
    arr = np.asarray(img2).astype(float)
    ao = 0.82 + 0.3 * fbm(rng, base=8, octaves=3)
    arr = arr * ao[..., None]
    return to_img(arr)


def tex_dirt():
    rng = np.random.default_rng(202)
    n1 = fbm(rng, base=4, octaves=6)
    n2 = fbm(rng, base=16, octaves=4)
    wx, wy = fbm(rng, base=4, octaves=3), fbm(rng, base=4, octaves=3)
    n1 = warp(n1, wx, wy, 40)
    base = gradient_map(0.7 * n1 + 0.3 * n2, [
        (0.0, (104, 66, 38)), (0.4, (142, 96, 56)), (0.7, (172, 124, 76)), (1.0, (196, 152, 98))])
    h = 0.6 * n1 + 0.4 * fbm(rng, base=32, octaves=4)
    base *= (0.75 + 0.4 * lambert(h, 6.0))[..., None]
    grain = rng.random((S, S))
    base *= (0.92 + 0.16 * grain)[..., None]
    img = to_img(base)
    d = ImageDraw.Draw(img)
    for _ in range(260):
        x, y = rng.random() * S, rng.random() * S
        r = rng.uniform(2, 7) if rng.random() < 0.85 else rng.uniform(7, 11)
        ry = r * rng.uniform(0.65, 1.0)
        g = rng.uniform(120, 190)
        warm = rng.uniform(0.9, 1.1)
        col = (int(g * warm), int(g * 0.92), int(g * 0.82 / warm))
        hi = tuple(min(255, int(c * 1.3)) for c in col)
        sh = (70, 46, 28)

        def peb(ox, oy, x=x, y=y, r=r, ry=ry, col=col, hi=hi, sh=sh):
            cx, cy = x + ox, y + oy
            d.ellipse([cx - r + 1, cy - ry + 2, cx + r + 1, cy + ry + 2], fill=sh)
            d.ellipse([cx - r, cy - ry, cx + r, cy + ry], fill=col)
            d.ellipse([cx - r * 0.6, cy - ry * 0.75, cx + r * 0.1, cy - ry * 0.05], fill=hi)
        draw_wrapped(d, peb)
    arr = np.asarray(img).astype(float)
    arr = 0.85 * arr + 0.15 * blur_wrap(arr, 1.0)
    return to_img(arr)


def tex_stone():
    rng = np.random.default_rng(303)
    wx, wy = fbm(rng, base=4, octaves=4), fbm(rng, base=4, octaves=4)
    f1, f2, cid, nc = voronoi(rng, S, 5, jitter=0.7, warp_amt=26, wx=wx, wy=wy)
    edge = f2 - f1
    mortar = np.clip((edge - 3.0) / 4.0, 0, 1)  # 0 in mortar lines, 1 inside stones
    cell_tone = rng.uniform(0.0, 1.0, nc)[cid]
    cell_hue = rng.uniform(-1, 1, nc)[cid]
    detail = fbm(rng, base=8, octaves=5)
    v = 0.55 * cell_tone + 0.45 * detail
    stone = gradient_map(v, [(0.0, (120, 118, 128)), (0.5, (160, 156, 162)), (1.0, (198, 192, 186))])
    stone[..., 0] += 10 * cell_hue
    stone[..., 2] -= 8 * cell_hue
    # bevel: stones rise towards their centres
    bevel = np.clip(edge / 18.0, 0, 1)
    h = smooth(bevel) * 0.6 + 0.08 * detail + 0.04 * fbm(rng, base=32, octaves=3)
    shade = 0.65 + 0.5 * lambert(h * 12, 3.0)
    stone *= shade[..., None]
    cracks = ridged(rng, base=8, octaves=3)
    stone *= (1 - 0.35 * np.clip((cracks - 0.88) / 0.1, 0, 1))[..., None]
    mortar_col = gradient_map(fbm(rng, base=16, octaves=3), [(0, (70, 64, 60)), (1, (104, 96, 88))])
    out = stone * mortar[..., None] + mortar_col * (1 - mortar[..., None])
    out *= (0.95 + 0.1 * rng.random((S, S)))[..., None]
    return to_img(out)


def tex_sand():
    rng = np.random.default_rng(404)
    n = fbm(rng, base=4, octaves=6)
    wx, wy = fbm(rng, base=2, octaves=3), fbm(rng, base=2, octaves=3)
    yy, xx = np.mgrid[0:S, 0:S].astype(float)
    # ripples: integer number of waves across the tile so they wrap
    phase = 2 * np.pi * (12 * yy / S + 2 * xx / S) + 7.0 * (wx - 0.5) * 2 * np.pi * 0.5 + 4 * (wy - 0.5)
    rip = 0.5 + 0.5 * np.sin(phase + 0.6 * np.sin(phase))
    h = 0.35 * rip + 0.65 * n
    base = gradient_map(0.6 * n + 0.4 * rip, [
        (0.0, (206, 172, 116)), (0.5, (230, 202, 146)), (1.0, (246, 226, 178))])
    base *= (0.82 + 0.3 * lambert(h, 8.0))[..., None]
    speck = rng.random((S, S))
    base[speck > 0.985] *= 0.7
    base[speck < 0.012] = base[speck < 0.012] * 0.6 + np.array([255, 255, 240]) * 0.4
    base *= (0.95 + 0.08 * rng.random((S, S)))[..., None]
    return to_img(base)


def tex_rock():
    rng = np.random.default_rng(505)
    wx, wy = fbm(rng, base=4, octaves=4), fbm(rng, base=4, octaves=4)
    n = fbm(rng, base=4, octaves=7, gain=0.6)
    n = warp(n, wx, wy, 60)
    rd = ridged(rng, base=8, octaves=4)
    # faceted rock plates from a warped toroidal Voronoi; plate borders become cracks
    f1, f2, cid, nc = voronoi(rng, S, 6, jitter=0.9, warp_amt=70, wx=wx, wy=wy)
    edge = f2 - f1
    plate = rng.uniform(0, 1, nc)[cid]
    crack = np.clip(1 - edge / 3.0, 0, 1) * np.clip((n - 0.25) * 4, 0.4, 1)
    fine = np.clip((rd - 0.9) / 0.08, 0, 1) * 0.6
    crack = np.maximum(crack, fine)
    facet = np.clip(edge / 30.0, 0, 1)
    h = 0.45 * n + 0.25 * rd + 0.25 * smooth(facet) + 0.1 * plate - 0.25 * crack
    v = 0.55 * n + 0.25 * plate + 0.2 * rd
    col = gradient_map(v, [
        (0.0, (70, 72, 84)), (0.35, (104, 106, 116)), (0.65, (140, 138, 140)), (1.0, (186, 180, 170))])
    tint = fbm(rng, base=2, octaves=3)
    col[..., 0] += 18 * (tint - 0.5)
    col[..., 2] -= 12 * (tint - 0.5)
    col *= (0.5 + 0.75 * lambert(h, 12.0))[..., None]
    col *= (1 - 0.7 * crack)[..., None]
    moss = np.clip((fbm(rng, base=4, octaves=4) - 0.6) / 0.12, 0, 1) * np.clip(h * 1.8 - 0.4, 0, 1)
    col = col * (1 - 0.55 * moss[..., None]) + np.array([72, 118, 52]) * 0.55 * moss[..., None]
    col *= (0.94 + 0.12 * rng.random((S, S)))[..., None]
    return to_img(col)


def tex_bark():
    rng = np.random.default_rng(606)
    # strongly anisotropic noise: many periods across x, few along y -> vertical fibres
    fib = np.zeros((S, S))
    amp, tot = 1.0, 0
    for o, (px, py) in enumerate([(8, 1), (16, 2), (32, 4), (64, 4), (128, 8)]):
        fib += amp * value_noise(rng, S, px, py)
        tot += amp
        amp *= 0.6
    fib /= tot
    wx, wy = fbm(rng, base=4, octaves=3), fbm(rng, base=4, octaves=3)
    fib = warp(fib, wx, wy * 0, 30)
    groove = 1 - np.abs(2 * fib - 1)
    grooves = np.clip((groove - 0.55) / 0.45, 0, 1)
    plates = fbm(rng, base=4, octaves=5)
    h = 0.6 * (1 - grooves) + 0.4 * plates
    col = gradient_map(0.6 * h + 0.4 * plates, [
        (0.0, (52, 32, 20)), (0.4, (92, 60, 36)), (0.75, (128, 88, 54)), (1.0, (156, 114, 74))])
    col *= (0.55 + 0.6 * lambert(h, 9.0))[..., None]
    col *= (1 - 0.55 * grooves ** 2)[..., None]
    knots = np.clip((fbm(rng, base=4, octaves=2) - 0.72) / 0.1, 0, 1)
    col *= (1 - 0.3 * knots)[..., None]
    return to_img(col)


def tex_leaves():
    rng = np.random.default_rng(707)
    base = gradient_map(fbm(rng, base=4, octaves=4), [(0, (22, 62, 26)), (1, (40, 96, 36))])
    img = to_img(base)
    d = ImageDraw.Draw(img)
    clump = fbm(rng, base=4, octaves=3)
    palette = [(34, 92, 34), (48, 124, 40), (66, 150, 48), (92, 176, 60), (128, 200, 76)]
    for layer in range(3):
        for _ in range(1400):
            x, y = rng.random() * S, rng.random() * S
            c = clump[int(y) % S, int(x) % S]
            if rng.random() > 0.35 + c * 0.9:
                continue
            L = rng.uniform(10, 20)
            W = L * rng.uniform(0.35, 0.5)
            a = rng.uniform(0, 2 * np.pi)
            idx = int(np.clip(layer * 1.3 + c * 2.5 + rng.normal(0, 0.6), 0, len(palette) - 1))
            col = palette[idx]
            hi = tuple(min(255, int(v * 1.25)) for v in col)
            sh = tuple(int(v * 0.45) for v in col)
            ca, sa = np.cos(a), np.sin(a)
            shape = [(-L / 2, 0), (-L / 4, -W / 2), (L / 4, -W / 2.2), (L / 2, 0), (L / 4, W / 2.2), (-L / 4, W / 2)]

            def leaf(ox, oy, x=x, y=y, col=col, hi=hi, sh=sh, ca=ca, sa=sa, shape=shape, L=L):
                pts = [(x + ox + u * ca - v * sa, y + oy + u * sa + v * ca) for u, v in shape]
                d.polygon([(px + 2, py + 3) for px, py in pts], fill=sh)
                d.polygon(pts, fill=col)
                d.line([(x + ox - L / 2 * ca, y + oy - L / 2 * sa), (x + ox + L / 2 * ca, y + oy + L / 2 * sa)],
                       fill=hi, width=1)
            draw_wrapped(d, leaf)
    arr = np.asarray(img).astype(float)
    arr *= (0.8 + 0.35 * fbm(rng, base=8, octaves=3))[..., None]
    return to_img(arr)


def tex_noise():
    rng = np.random.default_rng(808)
    n = 0.6 * fbm(rng, base=4, octaves=7, gain=0.55) + 0.4 * fft_noise(rng, beta=1.6)
    n = norm01(n)
    return Image.fromarray((n * 255 + 0.5).astype(np.uint8), "L")


# ----------------------------------------------------------------------------
# particle sprites (RGBA, 256x256)
# ----------------------------------------------------------------------------
P = 256


def polar():
    yy, xx = np.mgrid[0:P, 0:P].astype(float)
    x = (xx + 0.5 - P / 2) / (P / 2)
    y = (yy + 0.5 - P / 2) / (P / 2)
    return x, y, np.sqrt(x * x + y * y)


def rgba(alpha, rgb=(255, 255, 255)):
    a = np.clip(alpha, 0, 1)
    out = np.zeros((P, P, 4), np.uint8)
    for c in range(3):
        out[..., c] = rgb[c] if np.isscalar(rgb[c]) else np.clip(rgb[c], 0, 255)
    out[..., 3] = (a * 255 + 0.5).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def edge_fade(r):
    return np.clip((1.0 - r) / 0.08, 0, 1)


def spr_particle():
    x, y, r = polar()
    a = np.clip(1 - r, 0, 1) ** 2.2
    return rgba(a)


def spr_spark():
    x, y, r = polar()
    ax, ay = np.abs(x), np.abs(y)
    ray_h = np.exp(-ay / 0.025 * 1.0) * np.clip(1 - ax, 0, 1) ** 2.5
    ray_v = np.exp(-ax / 0.025) * np.clip(1 - ay, 0, 1) ** 2.5
    # thin diagonal rays
    u, v = (x + y) / np.sqrt(2), (x - y) / np.sqrt(2)
    diag = 0.35 * (np.exp(-np.abs(v) / 0.02) * np.clip(1 - np.abs(u) * 1.6, 0, 1) ** 3
                   + np.exp(-np.abs(u) / 0.02) * np.clip(1 - np.abs(v) * 1.6, 0, 1) ** 3)
    core = np.exp(-(r / 0.12) ** 2)
    glow = 0.35 * np.clip(1 - r, 0, 1) ** 4
    a = np.clip(ray_h + ray_v + diag + core + glow, 0, 1) * edge_fade(r * 0.98)
    return rgba(a)


def spr_ring():
    x, y, r = polar()
    a = np.exp(-((r - 0.72) / 0.09) ** 2) + 0.25 * np.exp(-((r - 0.72) / 0.25) ** 2)
    a = np.clip(a, 0, 1) * edge_fade(r)
    return rgba(a)


def spr_smoke():
    rng = np.random.default_rng(909)
    x, y, r = polar()
    n = np.zeros((P, P))
    amp, tot = 1.0, 0
    for o in range(6):
        n += amp * value_noise(rng, P, 4 * 2 ** o)
        tot += amp
        amp *= 0.55
    n /= tot
    # puffy blobs
    blobs = np.zeros((P, P))
    for _ in range(9):
        cx, cy = rng.normal(0, 0.22, 2)
        rr = rng.uniform(0.25, 0.45)
        blobs = np.maximum(blobs, np.clip(1 - ((x - cx) ** 2 + (y - cy) ** 2) / rr ** 2, 0, 1))
    # re-centre the puff
    wsum = blobs.sum()
    cx_, cy_ = (blobs * x).sum() / wsum, (blobs * y).sum() / wsum
    blobs = sample_wrap(blobs, np.mgrid[0:P, 0:P][1] + cx_ * P / 2, np.mgrid[0:P, 0:P][0] + cy_ * P / 2)
    shape = np.clip(blobs * 1.2 - 0.1, 0, 1) * np.clip(1 - r, 0, 1) ** 0.8
    a = np.clip(shape * (0.45 + 0.9 * n) - 0.08, 0, 1) ** 1.2 * edge_fade(r)
    a /= a.max()
    lum = 205 + 50 * n
    return rgba(a * 0.92, (lum, lum, lum))


# ----------------------------------------------------------------------------
def tile_check(img):
    a = np.asarray(img.convert("RGB")).astype(float)
    lr = np.mean(np.abs(a[:, 0] - a[:, -1]))
    tb = np.mean(np.abs(a[0] - a[-1]))
    inner_h = np.mean(np.abs(a[:, 1:] - a[:, :-1]))  # typical horizontal neighbour difference
    inner_v = np.mean(np.abs(a[1:] - a[:-1]))  # typical vertical neighbour difference
    return lr, tb, inner_h, inner_v


def main():
    os.makedirs(OUT, exist_ok=True)
    tiles = [("grass", tex_grass), ("dirt", tex_dirt), ("stone", tex_stone), ("sand", tex_sand),
             ("rock", tex_rock), ("bark", tex_bark), ("leaves", tex_leaves), ("noise", tex_noise)]
    sprites = [("particle", spr_particle), ("spark", spr_spark), ("ring", spr_ring), ("smoke", spr_smoke)]
    print("%-14s %9s %10s  %8s %8s %8s %s" % ("file", "bytes", "size", "LR-edge", "TB-edge", "inner h/v", "tile"))
    ok = True
    for name, fn in tiles:
        img = fn()
        path = os.path.join(OUT, name + ".png")
        img.save(path, optimize=True)
        lr, tb, ih, iv = tile_check(img)
        # a seamless tile's wrap-around edge difference should match ordinary neighbour differences
        good = lr <= ih * 1.5 + 1 and tb <= iv * 1.5 + 1
        ok &= good
        print("%-14s %9d %10s  %8.2f %8.2f %8s %s" % (name + ".png", os.path.getsize(path), "%dx%d" % img.size,
                                                     lr, tb, "%.1f/%.1f" % (ih, iv), "OK" if good else "SEAM?"))
    for name, fn in sprites:
        img = fn()
        path = os.path.join(OUT, name + ".png")
        img.save(path, optimize=True)
        a = np.asarray(img)[..., 3]
        print("%-14s %9d %10s  border-alpha-max=%d %s" % (name + ".png", os.path.getsize(path), "%dx%d" % img.size,
                                                       max(a[0].max(), a[-1].max(), a[:, 0].max(), a[:, -1].max()),
                                                       img.mode))
    print("Tiling:", "all OK" if ok else "CHECK SEAMS")


if __name__ == "__main__":
    main()
