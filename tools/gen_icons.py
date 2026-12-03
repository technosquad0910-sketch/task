#!/usr/bin/env python3
"""Procedural ability icons (128x128 RGBA) for Legends of Eternity.

Each icon = circular gradient emblem + metal frame (gold ornate frame for
ultimates) + bold symbolic glyph built from PIL primitives. Rendered at 4x and
downsampled for anti-aliasing. Deterministic.

Usage: python3 tools/gen_icons.py
"""
import os
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageChops

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "icons")
N = 512          # supersampled canvas
SIZE = 128       # final icon size
C = N / 2


# ----------------------------------------------------------------------------
# shape helpers. A shape is a list of ops in local coordinates (glyph space,
# roughly -180..180, y down). ops: ("poly", pts, fill) | ("circle", cx, cy, r, fill)
# | ("ellipse", cx, cy, rx, ry, rot, fill) | ("line", pts, width, fill) | ("arc", cx, cy, r, a0, a1, width, fill)
# fill 255 = add to glyph, 0 = cut out.
# ----------------------------------------------------------------------------
def xf(pts, rot=0.0, s=1.0, tx=0.0, ty=0.0):
    ca, sa = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    return [(C + tx + s * (x * ca - y * sa), C + ty + s * (x * sa + y * ca)) for x, y in pts]


def ellipse_pts(cx, cy, rx, ry, rot=0.0, n=48):
    ca, sa = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    out = []
    for i in range(n):
        t = 2 * math.pi * i / n
        x, y = rx * math.cos(t), ry * math.sin(t)
        out.append((cx + x * ca - y * sa, cy + x * sa + y * ca))
    return out


def arc_pts(cx, cy, r, a0, a1, n=40):
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / (n - 1))),
             cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / (n - 1)))) for i in range(n)]


def render_ops(d, ops, rot=0.0, s=1.0, tx=0.0, ty=0.0, gap=0):
    """Draw ops onto mask. gap>0 first carves a gap around 'add' ops so overlapping glyphs stay readable."""
    passes = [("gap", True), ("draw", False)] if gap else [("draw", False)]
    for kind, carving in passes:
        for op in ops:
            t = op[0]
            fill = op[-1]
            if carving and fill == 0:
                continue
            f = 0 if carving else fill
            w = gap * 2 if carving else 0
            if t == "poly":
                pts = xf(op[1], rot, s, tx, ty)
                d.polygon(pts, fill=f, outline=f if carving else None, width=w if carving else 1)
            elif t == "circle":
                _, cx, cy, r, _ = op
                (px, py), = xf([(cx, cy)], rot, s, tx, ty)
                rr = r * s + (gap if carving else 0)
                d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=f)
            elif t == "ellipse":
                _, cx, cy, rx, ry, er, _ = op
                pts = xf(ellipse_pts(cx, cy, rx, ry, er), rot, s, tx, ty)
                d.polygon(pts, fill=f, outline=f if carving else None, width=w if carving else 1)
            elif t == "line":
                _, pts, width, _ = op
                pts = xf(pts, rot, s, tx, ty)
                d.line(pts, fill=f, width=int(width * s + (2 * gap if carving else 0)), joint="curve")
                if not carving or True:
                    r = (width * s + (2 * gap if carving else 0)) / 2
                    for px, py in (pts[0], pts[-1]):
                        d.ellipse([px - r, py - r, px + r, py + r], fill=f)
            elif t == "arc":
                _, cx, cy, r, a0, a1, width, _ = op
                pts = xf(arc_pts(cx, cy, r, a0, a1), rot, s, tx, ty)
                ww = int(width * s + (2 * gap if carving else 0))
                d.line(pts, fill=f, width=ww, joint="curve")
                rr = ww / 2
                for px, py in (pts[0], pts[-1]):
                    d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=f)


# --- glyph library -----------------------------------------------------------
def g_sword(L=1.0):
    return [
        ("poly", [(0, -178 * L), (-30, -135 * L), (-30, 50), (30, 50), (30, -135 * L)], 255),
        ("poly", [(-4, -140 * L), (4, -140 * L), (4, 35), (-4, 35)], 0),       # fuller
        ("poly", [(-78, 48), (78, 48), (68, 80), (-68, 80)], 255),             # guard
        ("poly", [(-17, 80), (17, 80), (17, 140), (-17, 140)], 255),           # grip
        ("circle", 0, 160, 26, 255),                                           # pommel
    ]


def g_dagger():
    return [
        ("poly", [(0, -165), (-34, -90), (-30, 30), (30, 30), (34, -90)], 255),
        ("poly", [(-3, -120), (3, -120), (3, 15), (-3, 15)], 0),
        ("poly", [(-55, 30), (55, 30), (40, 50), (-40, 50)], 255),
        ("poly", [(-15, 50), (15, 50), (13, 110), (-13, 110)], 255),
        ("circle", 0, 127, 22, 255),
    ]


def g_star(n=5, r1=165, r2=68, rot=-90, fill=255):
    pts = []
    for i in range(2 * n):
        r = r1 if i % 2 == 0 else r2
        a = math.radians(rot + 180 * i / n)
        pts.append((r * math.cos(a), r * math.sin(a)))
    return [("poly", pts, fill)]


def g_sun():
    ops = []
    for i in range(12):
        a = math.radians(i * 30)
        r0, r1, w = 88, 165 if i % 2 == 0 else 135, 0.17
        ops.append(("poly", [(r0 * math.cos(a - w), r0 * math.sin(a - w)), (r1 * math.cos(a), r1 * math.sin(a)),
                             (r0 * math.cos(a + w), r0 * math.sin(a + w))], 255))
    ops += [("circle", 0, 0, 80, 255), ("circle", 0, 0, 58, 0), ("circle", 0, 0, 44, 255)]
    return ops


def g_orb():
    return [("circle", 0, 0, 120, 255), ("ellipse", -40, -45, 42, 26, -40, 0),
            ("arc", 0, 0, 152, 200, 340, 16, 255), ("arc", 0, 0, 152, 20, 160, 16, 255)]


def g_meteor():
    ops = []
    for i, (w, L) in enumerate(((48, 240), (34, 200), (26, 170))):
        off = (i - 1) * 46
        ops.append(("poly", [(-55 + off * 0.7, 55 - off * 0.7 - w), (175 + off * 0.3, -175 + off * 0.3),
                             (-55 + off * 0.7 + w, 55 - off * 0.7)], 255))
    ops += [("circle", -60, 60, 72, 255), ("circle", -60, 60, 58, 0), ("circle", -66, 66, 46, 255)]
    return ops


def g_shield():
    top = [(-125, -150), (0, -170), (125, -150)]
    body = top + [(125, -10), (95, 75), (0, 170), (-95, 75), (-125, -10)]
    inner = [(-95, -125), (0, -142), (95, -125), (95, -15), (70, 55), (0, 132), (-70, 55), (-95, -15)]
    return [("poly", body, 255), ("poly", inner, 0),
            ("poly", [(-78, -110), (0, -124), (78, -110), (78, -18), (56, 44), (0, 110), (-56, 44), (-78, -18)], 255),
            ("poly", [(-12, -110), (12, -110), (12, 100), (-12, 100)], 0),
            ("poly", [(-78, -30), (78, -30), (78, -6), (-78, -6)], 0)]


def g_hammer():
    return [("poly", [(-110, -150), (110, -150), (110, -60), (-110, -60)], 255),
            ("poly", [(-90, -130), (90, -130), (90, -122), (-90, -122)], 0),
            ("poly", [(-125, -140), (-110, -140), (-110, -70), (-125, -70)], 255),
            ("poly", [(110, -140), (125, -140), (125, -70), (110, -70)], 255),
            ("poly", [(-17, -60), (17, -60), (15, 165), (-15, 165)], 255),
            ("poly", [(-22, 100), (22, 100), (22, 115), (-22, 115)], 0)]


def g_axe():
    edge = arc_pts(-20, -80, 140, -42, 42, 24)
    head = [(14, -118)] + edge + [(14, -42)]
    return [("poly", head, 255),
            ("poly", [(-14, -105), (-70, -80), (-14, -55)], 255),
            ("arc", -20, -80, 112, -30, 30, 8, 0),
            ("poly", [(-18, -175), (18, -175), (16, 170), (-16, 170)], 255),
            ("circle", 0, -178, 22, 255)]


def g_arrow(L=170):
    return [("line", [(0, -L + 60), (0, L - 20)], 24, 255),
            ("poly", [(0, -L), (-46, -L + 82), (0, -L + 62), (46, -L + 82)], 255),
            ("poly", [(-6, L - 70), (-40, L - 30), (-40, L + 5), (-6, L - 30)], 255),
            ("poly", [(6, L - 70), (40, L - 30), (40, L + 5), (6, L - 30)], 255)]


def g_bow():
    return [("arc", 60, 0, 170, 125, 235, 26, 255),
            ("line", [(-37, -140), (-37, 140)], 6, 255)]


def g_flower():
    ops = []
    for i in range(6):
        a = i * 60
        ops.append(("ellipse", 85 * math.cos(math.radians(a)), 85 * math.sin(math.radians(a)), 70, 40, a, 255))
    ops += [("circle", 0, 0, 52, 0), ("circle", 0, 0, 40, 255)]
    for i in range(6):
        a = math.radians(i * 60 + 30)
        ops.append(("circle", 52 * math.cos(a), 52 * math.sin(a), 6, 0))
    return ops


def g_leaf():
    pts = []
    for i in range(41):
        t = i / 40
        y = -165 + 310 * t
        w = 105 * math.sin(math.pi * t) ** 0.9
        pts.append((w + 20 * math.sin(math.pi * t), y))
    for i in range(40, -1, -1):
        t = i / 40
        y = -165 + 310 * t
        w = 105 * math.sin(math.pi * t) ** 0.9
        pts.append((-w + 20 * math.sin(math.pi * t), y))
    ops = [("poly", pts, 255), ("line", [(0, -130), (10, 150)], 10, 0)]
    for k in range(4):
        y = -90 + k * 55
        ops.append(("line", [(5, y + 20), (70, y - 25)], 7, 0))
        ops.append(("line", [(5, y + 20), (-60, y - 25)], 7, 0))
    ops.append(("line", [(10, 140), (25, 180)], 14, 255))
    return ops


def g_tree():
    return [("poly", [(-25, 40), (25, 40), (40, 160), (-40, 160)], 255),
            ("poly", [(-40, 160), (-90, 172), (90, 172), (40, 160)], 255),
            ("circle", 0, -60, 95, 255), ("circle", -85, -10, 68, 255), ("circle", 85, -10, 68, 255),
            ("circle", -55, -125, 55, 255), ("circle", 55, -125, 55, 255),
            ("circle", -30, -75, 14, 0), ("circle", 40, -40, 12, 0), ("circle", -70, 5, 11, 0),
            ("circle", 75, -95, 10, 0)]


def g_bolt():
    return [("poly", [(40, -180), (-90, 20), (-10, 20), (-50, 180), (100, -40), (15, -40), (70, -180)], 255)]


def g_bullet():
    tip = [(0, -170)] + [(46 * math.sin(math.radians(a)), -110 + 60 * (1 - math.cos(math.radians(a)))) for a in ()]
    pts = [(-46, -60)]
    for i in range(13):
        a = math.radians(180 + 180 * i / 12)
        pts.append((46 * math.cos(a), -60 + 110 * math.sin(a)))
    pts.append((46, -60))
    return [("poly", pts, 255),
            ("poly", [(-50, -48), (50, -48), (50, 150), (-50, 150)], 255),
            ("poly", [(-50, -48), (50, -48), (50, -34), (-50, -34)], 0),
            ("poly", [(-58, 150), (58, 150), (58, 172), (-58, 172)], 255),
            ("poly", [(-50, 110), (50, 110), (50, 122), (-50, 122)], 0)]


def flame_pts(scale=1.0, n=60):
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        # teardrop with a flicker
        x = math.sin(t) * (1 - 0.15 * math.cos(3 * t))
        y = -math.cos(t)
        r = 1.0
        y = y * 1.35 - 0.25
        x = x * (0.55 + 0.45 * (y + 1.6) / 2.7) if y < 0.6 else x
        pts.append((x * 110 * scale * r, (y * 120 + 40) * scale))
    return pts


def g_flame():
    right = [(0, -178), (38, -108), (66, -142), (80, -66), (112, -82), (118, 30)]
    bottom = arc_pts(0, 40, 118, 0, 180, 30)
    left = [(-118, 30), (-108, -50), (-74, -26), (-64, -112), (-30, -78)]
    outer = right + bottom + left

    def shrink(k, dy):
        return [(x * k, (y - 40) * k + 40 + dy) for x, y in outer]
    return [("poly", outer, 255), ("poly", shrink(0.58, 22), 0), ("poly", shrink(0.36, 40), 255)]


def g_crosshair():
    return [("arc", 0, 0, 120, 0, 359, 22, 255),
            ("poly", [(-10, -175), (10, -175), (10, -75), (-10, -75)], 255),
            ("poly", [(-10, 75), (10, 75), (10, 175), (-10, 175)], 255),
            ("poly", [(-175, -10), (-75, -10), (-75, 10), (-175, 10)], 255),
            ("poly", [(75, -10), (175, -10), (175, 10), (75, 10)], 255),
            ("circle", 0, 0, 20, 255)]


def g_eye():
    pts = arc_pts(0, 110, 210, -142, -38, 40) + arc_pts(0, -110, 210, 38, 142, 40)
    return [("poly", pts, 255), ("circle", 0, 0, 72, 0), ("circle", 0, 0, 56, 255),
            ("ellipse", 0, 0, 14, 44, 0, 0), ("circle", 26, -24, 12, 0)]


def g_spiral():
    ops = []
    for arm in range(3):
        pts = []
        for i in range(60):
            t = i / 59
            a = math.radians(arm * 120 + t * 300)
            r = 40 + 135 * t
            pts.append((r * math.cos(a), r * math.sin(a)))
        ops.append(("line", pts, 26 * 1.0, 255))
    ops += [("circle", 0, 0, 58, 255), ("circle", 0, 0, 38, 0)]
    return ops


def g_claws():
    ops = []
    for k in (-1, 0, 1):
        pts_l = []
        pts_r = []
        for i in range(21):
            t = i / 20
            y = -160 + 320 * t
            x = k * 70 + 50 * math.sin(math.pi * t * 0.9) - 25
            w = 22 * math.sin(math.pi * t) + 2
            pts_l.append((x - w, y))
            pts_r.append((x + w, y))
        ops.append(("poly", pts_l + pts_r[::-1], 255))
    return ops


def g_shockwave():
    return [("arc", 0, 70, 160, 200, 340, 18, 255), ("arc", 0, 70, 115, 205, 335, 18, 255),
            ("poly", [(-160, 105), (160, 105), (160, 125), (-160, 125)], 255),
            ("poly", [(-40, -175), (40, -175), (40, -40), (75, -40), (0, 50), (-75, -40), (-40, -40)], 255)]


def g_tower():
    ops = [("poly", [(-95, -95), (95, -95), (80, 165), (-80, 165)], 255),
           ("poly", [(-125, -125), (125, -125), (125, -80), (-125, -80)], 255)]
    for i in range(5):
        x = -125 + i * 55
        ops.append(("poly", [(x, -170), (x + 30, -170), (x + 30, -125), (x, -125)], 255))
    ops += [("poly", [(-30, 165), (-30, 85)] + arc_pts(0, 85, 30, 180, 360, 12) + [(30, 165)], 0),
            ("poly", [(-55, -50), (-35, -50), (-35, 0), (-55, 0)], 0),
            ("poly", [(35, -50), (55, -50), (55, 0), (35, 0)], 0)]
    return ops


def g_crescent():
    return [("circle", 0, 0, 150, 255), ("circle", 60, -45, 125, 0),
            ("line", [(40, 60), (170, 60)], 14, 255), ("line", [(70, 110), (160, 110)], 12, 255),
            ("line", [(20, 155), (120, 155)], 10, 255)]


def g_plus():
    return [("poly", [(-45, -150), (45, -150), (45, -45), (150, -45), (150, 45), (45, 45), (45, 150),
                      (-45, 150), (-45, 45), (-150, 45), (-150, -45), (-45, -45)], 255),
            ("poly", [(-25, -130), (25, -130), (25, -25), (130, -25), (130, 25), (25, 25), (25, 130),
                      (-25, 130), (-25, 25), (-130, 25), (-130, -25), (-25, -25)], 0),
            ("poly", [(-15, -120), (15, -120), (15, -15), (120, -15), (120, 15), (15, 15), (15, 120),
                      (-15, 120), (-15, 15), (-120, 15), (-120, -15), (-15, -15)], 255)]


def g_recall():
    return [("arc", 0, 0, 125, -60, 230, 34, 255),
            ("poly", [(62, -170), (150, -110), (40, -60)], 255),
            ("poly", [(0, -55), (60, -5), (40, -5), (40, 60), (-40, 60), (-40, -5), (-60, -5)], 255)]


def g_burst():
    rng = np.random.default_rng(7)
    pts = []
    for i in range(28):
        a = 2 * math.pi * i / 28
        r = 170 if i % 2 == 0 else 85 + rng.uniform(-10, 15)
        if i % 4 == 2:
            r = 135
        pts.append((r * math.cos(a), r * math.sin(a)))
    return [("poly", pts, 255), ("circle", 0, 0, 62, 0), ("circle", 0, 0, 44, 255)]


def g_sparkle():
    return g_star(4, 175, 42, -90) + [("circle", 95, -95, 30, 255), ("circle", -100, 100, 20, 255)]


# glyph compositions: list of (ops, rot, scale, tx, ty, gap)
def comp(*layers):
    return list(layers)


GLYPHS = {
    "sword": comp((g_sword(), 0, 0.95, 0, 0, 0)),
    "sun": comp((g_sun(), 0, 1.0, 0, 0, 0)),
    "sunblade": comp((g_sun(), 0, 1.0, 0, 0, 0), (g_sword(), 0, 0.95, 0, 0, 16)),
    "star": comp((g_star(), 0, 1.0, 0, 12, 0), (g_star(4, 40, 10), 0, 1, 110, -110, 0)),
    "orb": comp((g_orb(), 0, 1.0, 0, 0, 0)),
    "meteor": comp((g_meteor(), 0, 1.0, 0, 0, 0)),
    "shield": comp((g_shield(), 0, 0.98, 0, 0, 0)),
    "shockwave": comp((g_shockwave(), 0, 1.0, 0, 0, 0)),
    "tower": comp((g_tower(), 0, 0.98, 0, 0, 0)),
    "dagger": comp((g_dagger(), 35, 1.15, 0, 0, 0)),
    "crescent": comp((g_crescent(), 0, 1.0, -10, 0, 0)),
    "daggers": comp((g_dagger(), -35, 1.05, 0, 0, 0), (g_dagger(), 35, 1.05, 0, 0, 14)),
    "arrow": comp((g_arrow(), 45, 1.05, 0, 0, 0)),
    "arrows3": comp((g_arrow(150), -28, 0.95, -20, 5, 0), (g_arrow(150), 28, 0.95, 20, 5, 10),
                    (g_arrow(160), 0, 1.0, 0, 0, 10)),
    "bowshot": comp((g_bow(), 45, 1.0, 0, 0, 0), (g_arrow(), 45, 1.0, 0, 0, 10)),
    "flower": comp((g_flower(), 0, 1.05, 0, 0, 0)),
    "leaf": comp((g_leaf(), 30, 1.0, 0, 0, 0)),
    "tree": comp((g_tree(), 0, 0.95, 0, 0, 0)),
    "axe": comp((g_axe(), 20, 0.95, 0, 0, 0)),
    "claws": comp((g_claws(), 20, 0.95, 0, 0, 0)),
    "axes": comp((g_axe(), -30, 0.85, -5, 0, 0), (g_axe(), 30, 0.85, 5, 0, 12)),
    "voidorb": comp((g_orb() + g_star(4, 80, 18, -90, 0) + [("circle", 0, 0, 16, 255)], 0, 0.95, 0, 0, 0)),
    "eye": comp((g_eye(), 0, 0.95, 0, 0, 0)),
    "spiral": comp((g_spiral(), 0, 1.0, 0, 0, 0)),
    "hammer": comp((g_hammer(), 35, 0.95, 0, 0, 0)),
    "bolt": comp((g_bolt(), 0, 1.0, 0, 0, 0)),
    "stormhammer": comp((g_hammer(), -35, 0.85, 0, 0, 0), (g_bolt(), 0, 0.8, 30, 10, 14)),
    "bullet": comp((g_bullet(), 40, 0.95, 0, 0, 0)),
    "flame": comp((g_flame(), 0, 1.0, 0, 0, 0)),
    "burst": comp((g_burst(), 0, 1.0, 0, 0, 0), (g_crosshair(), 0, 0.55, 0, 0, 10)),
    "sparkle": comp((g_sparkle(), 0, 1.0, 0, 0, 0)),
    "plus": comp((g_plus(), 0, 1.0, 0, 0, 0)),
    "recall": comp((g_recall(), 0, 1.0, 0, 0, 0)),
    "swords": comp((g_sword(0.85), -40, 0.9, 0, 0, 0), (g_sword(0.85), 40, 0.9, 0, 0, 14)),
}

# id -> (glyph, top color, bottom color, glyph tint)
ICONS = {
    "kaelen_1": ("sword", (255, 214, 92), (168, 94, 10), (255, 236, 170)),
    "kaelen_2": ("sun", (255, 222, 110), (190, 100, 12), (255, 244, 190)),
    "kaelen_u": ("sunblade", (255, 236, 140), (176, 80, 8), (255, 248, 200)),
    "lyra_1": ("star", (110, 170, 255), (24, 40, 140), (200, 225, 255)),
    "lyra_2": ("orb", (96, 150, 255), (30, 30, 120), (190, 220, 255)),
    "lyra_u": ("meteor", (130, 120, 255), (16, 24, 100), (210, 220, 255)),
    "thorne_1": ("shield", (150, 210, 225), (36, 70, 96), (220, 245, 255)),
    "thorne_2": ("shockwave", (120, 205, 230), (30, 64, 90), (210, 245, 255)),
    "thorne_u": ("tower", (160, 220, 235), (28, 58, 84), (225, 248, 255)),
    "vex_1": ("dagger", (180, 100, 240), (50, 14, 90), (236, 205, 255)),
    "vex_2": ("crescent", (160, 80, 220), (40, 10, 76), (230, 200, 255)),
    "vex_u": ("daggers", (200, 110, 255), (44, 8, 80), (240, 210, 255)),
    "seren_1": ("arrow", (130, 220, 110), (20, 92, 40), (220, 255, 200)),
    "seren_2": ("arrows3", (120, 210, 100), (18, 84, 46), (220, 255, 200)),
    "seren_u": ("bowshot", (150, 235, 120), (16, 80, 36), (230, 255, 210)),
    "mira_1": ("flower", (255, 120, 196), (40, 160, 70), (255, 230, 240)),
    "mira_2": ("leaf", (255, 130, 200), (30, 150, 60), (220, 255, 210)),
    "mira_u": ("tree", (255, 130, 205), (26, 140, 52), (240, 255, 230)),
    "grak_1": ("axe", (240, 90, 70), (100, 10, 10), (255, 215, 200)),
    "grak_2": ("claws", (230, 70, 50), (90, 8, 8), (255, 210, 190)),
    "grak_u": ("axes", (255, 100, 70), (96, 6, 6), (255, 225, 205)),
    "nyx_1": ("voidorb", (150, 90, 230), (22, 6, 50), (225, 200, 255)),
    "nyx_2": ("eye", (140, 80, 220), (18, 4, 44), (220, 190, 255)),
    "nyx_u": ("spiral", (170, 100, 255), (14, 2, 36), (230, 205, 255)),
    "bram_1": ("hammer", (255, 160, 60), (30, 110, 150), (220, 250, 255)),
    "bram_2": ("bolt", (80, 220, 255), (190, 90, 20), (255, 250, 200)),
    "bram_u": ("stormhammer", (255, 170, 70), (20, 120, 170), (225, 252, 255)),
    "ryn_1": ("bullet", (255, 150, 50), (140, 30, 10), (255, 230, 180)),
    "ryn_2": ("flame", (255, 180, 60), (170, 30, 10), (255, 240, 170)),
    "ryn_u": ("burst", (255, 190, 70), (150, 20, 6), (255, 245, 190)),
    "flash": ("sparkle", (255, 240, 120), (190, 140, 10), (255, 255, 225)),
    "heal": ("plus", (120, 240, 140), (20, 120, 60), (230, 255, 230)),
    "recall": ("recall", (110, 200, 255), (20, 60, 150), (220, 240, 255)),
    "attack": ("swords", (220, 110, 90), (90, 30, 30), (245, 230, 225)),
}


# ----------------------------------------------------------------------------
def grids():
    yy, xx = np.mgrid[0:N, 0:N].astype(float)
    x = (xx + 0.5 - C) / C
    y = (yy + 0.5 - C) / C
    return x, y, np.sqrt(x * x + y * y), np.arctan2(y, x)


X, Y, R, A = grids()


def lerp(a, b, t):
    return np.asarray(a, float) + (np.asarray(b, float) - np.asarray(a, float)) * t[..., None]


def disk(r_out, soft=1.5 / C):
    return np.clip((r_out - R) / soft, 0, 1)


def build_icon(icon_id, glyph, top, bot, tint, ult):
    inner_r = 0.80 if ult else 0.86
    # --- background: diagonal gradient + radial light + vignette
    t = np.clip((Y * 0.8 + X * 0.3 + 1) / 2, 0, 1)
    bg = lerp(top, bot, t)
    light = np.exp(-((X + 0.15) ** 2 + (Y + 0.25) ** 2) / 0.35)
    bg = bg * (0.75 + 0.45 * light[..., None])
    vign = np.clip(1 - (R / inner_r) ** 4 * 0.55, 0, 1)
    bg *= vign[..., None]
    rays = 0.5 + 0.5 * np.cos(A * (16 if ult else 12))
    bg *= (0.92 + 0.1 * rays * np.clip(R / inner_r, 0, 1))[..., None]
    bg = np.clip(bg, 0, 255)

    # --- glyph mask
    m = Image.new("L", (N, N), 0)
    d = ImageDraw.Draw(m)
    for ops, rot, s, tx, ty, gap in GLYPHS[glyph]:
        s2 = s * (0.9 if ult else 0.98)
        render_ops(d, ops, rot, s2, tx * s2, ty * s2, gap)
    mask = np.asarray(m).astype(float) / 255
    # clip glyph to the inner disk
    mask *= disk(inner_r - 0.03, 3 / C)

    # glow behind glyph
    glow = np.asarray(m.filter(ImageFilter.GaussianBlur(22))).astype(float) / 255
    bg = bg + (np.array(tint, float) - bg) * (0.55 * glow)[..., None]
    # drop shadow
    sh = Image.fromarray((mask * 255).astype(np.uint8)).transform(
        (N, N), Image.AFFINE, (1, 0, -7, 0, 1, -10)).filter(ImageFilter.GaussianBlur(7))
    sh = np.asarray(sh).astype(float) / 255
    bg *= (1 - 0.55 * sh)[..., None]
    # dark outline
    outl = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(13))).astype(float) / 255
    outline_col = np.array(bot, float) * 0.25
    bg = bg * (1 - outl[..., None]) + outline_col * outl[..., None]
    # glyph fill: vertical gradient white -> tint, with a bevel highlight
    gt = np.clip((Y + 0.7) / 1.4, 0, 1)
    fill = lerp((255, 255, 255), tint, gt ** 0.8)
    edge = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(9))).astype(float) / 255
    rim = np.clip(mask - edge, 0, 1)
    fill = fill * (1 - 0.18 * rim[..., None])
    hl_shift = np.roll(np.roll(mask, 6, 0), 6, 1)
    hl = np.clip(mask - hl_shift, 0, 1)
    fill = fill + (255 - fill) * (0.6 * hl[..., None])
    bg = bg * (1 - mask[..., None]) + fill * mask[..., None]

    # --- frame
    if ult:
        gold_hi, gold_lo = np.array((255, 238, 160.0)), np.array((150, 92, 20.0))
        ring_in, ring_out = inner_r, 0.975
        fr = np.clip((R - ring_in) / (ring_out - ring_in), 0, 1)
        shade = 0.5 + 0.5 * np.cos(fr * np.pi * 2 - np.pi * 0.6)  # bevel
        metal = lerp(gold_lo, gold_hi, np.clip(shade * 0.7 + 0.3 * (0.5 - Y * 0.5), 0, 1))
        # engraved notches
        notch = (np.abs(np.sin(A * 24)) > 0.92) & (fr > 0.3) & (fr < 0.7)
        metal[notch] *= 0.7
    else:
        lo, hi = np.array((70, 74, 86.0)), np.array((220, 224, 232.0))
        ring_in, ring_out = inner_r, 0.97
        fr = np.clip((R - ring_in) / (ring_out - ring_in), 0, 1)
        shade = 0.5 + 0.5 * np.cos(fr * np.pi * 2 - np.pi * 0.6)
        metal = lerp(lo, hi, np.clip(shade * 0.6 + 0.4 * (0.5 - Y * 0.5), 0, 1))
        metal = metal * 0.8 + lerp(np.array(bot, float), np.array(top, float), np.full(R.shape, 0.5)) * 0.2
    ring = np.clip((R - ring_in) / (1.5 / C), 0, 1)
    rgb = bg * (1 - ring[..., None]) + metal * ring[..., None]
    # thin dark lines at ring borders
    for rr in (ring_in, ring_out - 0.012):
        line = np.exp(-((R - rr) / (2.2 / C)) ** 2)
        rgb *= (1 - 0.6 * line)[..., None]
    alpha = disk(ring_out, 2 / C)

    img = Image.fromarray(np.dstack([np.clip(rgb, 0, 255), alpha * 255]).astype(np.uint8), "RGBA")

    if ult:
        d = ImageDraw.Draw(img)
        # 4 gems at N/E/S/W + small spikes on diagonals
        gem_col = tuple(int(v) for v in top)
        for k in range(4):
            a = math.radians(k * 90 - 90)
            cx, cy = C + math.cos(a) * C * 0.89, C + math.sin(a) * C * 0.89
            g = 30
            pts = [(cx + math.cos(a) * g, cy + math.sin(a) * g), (cx - math.sin(a) * g * 0.7, cy + math.cos(a) * g * 0.7),
                   (cx - math.cos(a) * g, cy - math.sin(a) * g), (cx + math.sin(a) * g * 0.7, cy - math.cos(a) * g * 0.7)]
            d.polygon(pts, fill=(120, 70, 10, 255))
            inner = [(cx + (px - cx) * 0.72, cy + (py - cy) * 0.72) for px, py in pts]
            d.polygon(inner, fill=gem_col + (255,))
            d.ellipse([cx - 7 - 4, cy - 7 - 6, cx + 3 - 4, cy + 3 - 6], fill=(255, 255, 255, 220))
        for k in range(4):
            a = math.radians(k * 90 - 45)
            cx, cy = C + math.cos(a) * C * 0.885, C + math.sin(a) * C * 0.885
            g = 18
            pts = [(cx + math.cos(a) * g * 1.5, cy + math.sin(a) * g * 1.5), (cx - math.sin(a) * g, cy + math.cos(a) * g),
                   (cx - math.cos(a) * g * 0.6, cy - math.sin(a) * g * 0.6), (cx + math.sin(a) * g, cy - math.cos(a) * g)]
            d.polygon(pts, fill=(255, 226, 130, 255), outline=(120, 70, 10, 255), width=4)

    return img.resize((SIZE, SIZE), Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    total = 0
    for icon_id, (glyph, top, bot, tint) in ICONS.items():
        ult = icon_id.endswith("_u")
        img = build_icon(icon_id, glyph, top, bot, tint, ult)
        path = os.path.join(OUT, icon_id + ".png")
        img.save(path, optimize=True)
        sz = os.path.getsize(path)
        total += sz
        print("%-14s %7d B  %s %s%s" % (icon_id + ".png", sz, "x".join(map(str, img.size)), img.mode,
                                        "  (ultimate frame)" if ult else ""))
    print("%d icons, %d bytes total" % (len(ICONS), total))


if __name__ == "__main__":
    main()
