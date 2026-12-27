"""Chinatown street dressing: which researched shop gets which upper-storey sign, produce stand or window, and one painted sheet with all of it.
  in : public/data/storefronts/*.bin (researched shops: pipeline/stores/chinatown.json), sign fonts (argv[1] = folder with the original Google Fonts .ttf files)
  out: public/data/landmarks-hoods/chinatown.webp + chinatown.json, drawn by src/landmarks/_chinatown_dress.js
Text on signs: names of the real shops, the plain Chinese word for the kind of business (types.js VOCAB style), ordinary menu and vegetable words. Nothing else.
Run: cd pipeline && python3 build_chinatown.py <fonts>      (after build_storefronts.py)"""
import gzip, json, math, random, re, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from fontTools.ttLib import TTFont
from common import DATA

SRC = Path(sys.argv[1]); S, SH = 2048, 3072
TYPES = re.search(r"TYPES = \[(.*?)\]", (DATA.parent.parent / "src/modules/storefronts/types.js").read_text(), re.S)[1].replace("'", "").replace("\n", "").replace(" ", "").split(",")
CJK = re.compile("[\u3400-\u9fff]")

# ------------------------------------------------------------------ units
def unpack(p):
    b = gzip.decompress(p.read_bytes()); n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n]); T = dict(u8="u1", i8="i1", u16="<u2", i16="<i2", u32="<u4", i32="<i4", f32="<f4")
    return h["meta"], {k: np.frombuffer(b, T[t], c, 4 + n + o) for k, (t, o, c) in h["arrays"].items()}
def i32(v): v &= 0xffffffff; return v - (1 << 32) if v >> 31 else v
U = []
for tx, tz in [(-1, -1), (-1, -2), (-2, -2)]:
    m, a = unpack(DATA / f"storefronts/{tx}_{tz}.bin")
    for i in range(len(a["x"])):
        x, z, d = a["x"][i] / 60 + tx * 1024, a["z"][i] / 60 + tz * 1024, a["dir"][i] / 65536 * 2 * math.pi
        if not (-1130 < x < -640 and -1665 < z < -830) or a["flags"][i] & 2: continue
        nx, nz, zh = math.cos(d), math.sin(d), a["lang"][i] == 1
        nm = "" if a["name"][i] == 65535 else m["names"][a["name"][i]]
        if not zh and not nm.startswith("Lucky Moose"): continue
        sg = m["signs"][a["sg"][i]] if "sg" in a and a["sg"][i] != 65535 else None
        U.append(dict(x=x, z=z, nx=nx, nz=nz, w=a["w"][i] / 100, h=a["h"][i] / 10, type=int(a["type"][i]), t=TYPES[a["type"][i]] if a["type"][i] < len(TYPES) else "", flags=int(a["flags"][i]), walk=a["walk"][i] / 10,
                      name="" if a["name"][i] == 65535 else m["names"][a["name"][i]], sign=sg, seed=i32(int(a["x"][i]) * 7919 ^ int(a["z"][i]) * 104729)))
SHOPS = [(-966.13, -1389.35), (-813.68, -894.7)]             # walk-in rooms keep their fronts free
print(len(U), "units on Spadina and Dundas")

# ------------------------------------------------------------------ painting
fonts = {}
def font(k, size, wght=None):
    q = (k, int(size), wght)
    if q not in fonts:
        f = ImageFont.truetype(str(SRC / f"{k}.ttf"), int(size))
        if wght: f.set_variation_by_axes([wght])
        fonts[q] = f
    return fonts[q]
cover = {k: set(TTFont(SRC / f"{k}.ttf", lazy=True).getBestCmap()) for k in ("NotoSansTC", "NotoSerifTC", "NotoSansSC", "MaShanZheng")}
def zhfont(t, pref):
    for k in (pref, "NotoSansTC", "NotoSansSC"):
        if all(ord(c) in cover[k] or ord(c) < 128 for c in t): return k
    raise SystemExit("no glyphs for " + t)
W8 = {"NotoSansTC": 900, "NotoSerifTC": 900, "NotoSansSC": 900, "Montserrat": 700, "Oswald": 600}
def fit(d, box, t, k, fill, wght=None, stroke=None):
    wght = wght or W8.get(k)
    x, y, w, h = box; f = font(k, 100, wght); b = f.getbbox(t); s = min(w / max(1, b[2] - b[0]), h / max(1, b[3] - b[1])) * 100; f = font(k, max(6, s), wght); b = f.getbbox(t)
    p = (x + (w - (b[2] - b[0])) / 2 - b[0], y + (h - (b[3] - b[1])) / 2 - b[1])
    if stroke: d.text((p[0] + 2, p[1] + 3), t, font=f, fill=stroke)
    d.text(p, t, font=f, fill=fill)
PAL = [("#c3161c", "#ffffff"), ("#c3161c", "#ffe14a"), ("#ffd21f", "#c3161c"), ("#f6f3ea", "#c3161c"), ("#0f6b3c", "#ffffff"), ("#0f6b3c", "#ffe14a"), ("#f6f3ea", "#0f6b3c"), ("#ffd21f", "#17181a"), ("#f6f3ea", "#17181a"), ("#123c86", "#ffffff"), ("#b3151d", "#f7e3b0"), ("#1b1a1c", "#e9bd57"), ("#e2641f", "#ffffff")]
def wear(im, r, k=1.0):
    d = ImageDraw.Draw(im, "RGBA"); w, h = im.size
    for _ in range(int(5 + w / 40)): x = r.randrange(w); d.line([(x, h - r.randrange(max(2, h // 2))), (x, h)], fill=(60, 45, 30, int(18 * k)), width=2)
    return im
def vertical(zh, en, pal, w, h, r, ser):
    bg, fg = pal; im = Image.new("RGB", (w, h), bg); d = ImageDraw.Draw(im); k = zhfont(zh, "NotoSerifTC" if ser else "NotoSansTC"); foot = int(w * .42) if en else int(w * .08)
    if r.random() < .6: d.rectangle([w * .05, w * .05, w * .95, h - w * .05], outline=fg, width=max(2, w // 32))
    n = len(zh); c = (h - foot - w * .12) / n
    for i, g in enumerate(zh): s = min(w * .74, c * .9); fit(d, (w / 2 - s / 2, w * .1 + i * c + (c - s) / 2, s, s), g, k, fg, W8.get(k))
    if en:
        q = en.upper().split(" "); q = q if len(q) < 4 else q[:3]; y = h - foot - w * .02; lh = (foot - w * .06) / len(q)
        for i, t in enumerate(q): fit(d, (w * .1, y + i * lh + lh * .1, w * .8, lh * .72), t, "Oswald", fg, 600)
    return wear(im, r)
def horizontal(zh, en, pal, w, h, r, ser):
    bg, fg = pal; im = Image.new("RGB", (w, h), bg); d = ImageDraw.Draw(im); k = zhfont(zh, "NotoSerifTC" if ser else "NotoSansTC") if zh else None; c2 = fg
    if r.random() < .35 and zh and en: c2 = bg; d.rectangle([0, h * .66, w, h], fill=fg)
    else: d.rectangle([3, 3, w - 4, h - 4], outline=fg, width=max(2, h // 40))
    if zh and en:
        n = len(zh); s = min(h * .52, w * .9 / n); gap = min(s * 1.25, w * .92 / n)
        for i, g in enumerate(zh): fit(d, (w / 2 + (i - n / 2) * gap + (gap - s) / 2, h * .08 + (h * .52 - s) / 2, s, s), g, k, fg, W8.get(k))
        fit(d, (w * .06, h * .71, w * .88, h * .2), en.upper(), r.choice(["Oswald", "ArchivoBlack", "Montserrat"]), c2, None)
    else: fit(d, (w * .07, h * .2, w * .86, h * .6), zh or en, k or "ArchivoBlack", fg, W8.get(k) if k else None)
    return wear(im, r)

# --- goods
def produce(kind, r, n=128):
    N = n * 2; base = dict(orange="#b5560f", apple="#6e1410", lemon="#b88b10", lime="#3d6a1a", mango="#b5701a", greens="#24501c", bok="#5f8a3a", egg="#2c1338", dragon="#a81c55", tomato="#8c1a10", potato="#6b4a2a", pear="#a89a50", carrot="#a8480f", garlic="#a89c8c")[kind]
    top = dict(orange="#ff9a2e", apple="#d8342a", lemon="#ffe04a", lime="#8cc83c", mango="#ffc04a", greens="#5fa03a", bok="#e9f2d4", egg="#6a3a86", dragon="#f0508c", tomato="#f0503a", potato="#b98a58", pear="#f0e6a0", carrot="#ff8c3a", garlic="#fbf6ec")[kind]
    im = Image.new("RGB", (N, N), base); d = ImageDraw.Draw(im); B, T = [np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], float) for c in (base, top)]
    leafy, longy = kind in ("greens", "bok"), kind in ("egg", "carrot"); rad = N * (.1 if leafy or longy else .085 if kind in ("lime", "garlic", "tomato") else .11)
    for _ in range(260 if leafy else 170):
        x, y, a, k = r.random() * N, r.random() * N, r.random() * 6.3, .75 + r.random() * .3
        for ox in (-N, 0, N):
            for oy in (-N, 0, N):
                X, Y = x + ox, y + oy
                if not (-N * .3 < X < N * 1.3 and -N * .3 < Y < N * 1.3): continue
                if leafy:
                    L = rad * 2.1; p = [(X + math.cos(a + t) * L * q, Y + math.sin(a + t) * L * q) for t, q in ((0, 1), (.45, .7), (2.6, .55), (3.7, .55), (5.83, .7))]; d.polygon(p, fill=tuple(int(v) for v in np.clip(B * k * 1.2 if kind == "bok" else (B + (T - B) * r.random()) * k, 0, 255))); d.line([(X, Y), p[0]], fill=tuple(int(v) for v in np.clip(T * k, 0, 255)), width=5 if kind == "bok" else 2)
                    if kind == "bok": d.line([(X, Y), (X - math.cos(a) * L, Y - math.sin(a) * L)], fill=tuple(int(v) for v in np.clip(T * k, 0, 255)), width=16)
                else:
                    for s in range(7):
                        f = s / 6; q = 1 - f * .8; c = tuple(int(v) for v in np.clip((B * .55 + (T - B * .55) * f ** .7) * k, 0, 255)); ex, ey = (rad * 1.9 * q, rad * .62 * q) if longy else (rad * q, rad * q); X2, Y2 = X - rad * .22 * f, Y - rad * .28 * f
                        if longy: d.line([(X2 - math.cos(a) * ex, Y2 - math.sin(a) * ex), (X2 + math.cos(a) * ex, Y2 + math.sin(a) * ex)], fill=c, width=max(2, int(ey * 2)))
                        else: d.ellipse([X2 - ex, Y2 - ey, X2 + ex, Y2 + ey], fill=c)
                    if kind == "dragon":
                        for q in range(4): t = a + q * 1.57; d.line([(X, Y), (X + math.cos(t) * rad * 1.15, Y + math.sin(t) * rad * 1.15)], fill=(110, 160, 60), width=4)
    return im.resize((n, n), Image.LANCZOS)
KINDS = ["orange", "apple", "lemon", "lime", "mango", "greens", "bok", "egg", "dragon", "tomato", "potato", "pear", "carrot", "garlic"]
PRICE = [("臍橙", "ORANGES", "1.29 /lb"), ("蘋果", "APPLES", "1.49 /lb"), ("檸檬", "LEMONS", "4 / $2"), ("青檸", "LIMES", "5 / $2"), ("芒果", "MANGO", "12.99 /box"), ("菜心", "CHOY SUM", "1.99 /lb"), ("白菜", "BOK CHOY", "1.49 /lb"), ("茄子", "EGGPLANT", "1.69 /lb"), ("火龍果", "DRAGON FRUIT", "3.99 /lb"), ("番茄", "TOMATO", "1.29 /lb"), ("馬鈴薯", "POTATO", "0.79 /lb"), ("雪梨", "PEARS", "1.99 /lb"), ("紅蘿蔔", "CARROTS", "0.89 /lb"), ("蒜頭", "GARLIC", "2.99 /lb")]
def price(i, r):
    zh, en, p = PRICE[i]; im = Image.new("RGB", (128, 88), r.choice(["#e9dcc0", "#f4f1e6", "#d8bd8c", "#ffe95a"])); d = ImageDraw.Draw(im); k = zhfont(zh, "MaShanZheng"); fit(d, (6, 4, 116, 36), zh, k, "#b3151d" if r.random() < .5 else "#17181a"); fit(d, (14, 42, 100, 12), en, "Kalam", "#17181a"); fit(d, (10, 57, 108, 26), "$" + p if "$" not in p else p, "Kalam", "#17181a"); return im
def carton(k, r):
    im = Image.new("RGB", (160, 112), ["#b98d58", "#c49a66", "#e8e4d8"][k]); d = ImageDraw.Draw(im); c = ["#1f6b35", "#b3151d", "#1f5fa8"][k]; d.rectangle([0, 52, 160, 57], fill="#a57c4a" if k < 2 else "#cfcabc"); zh, en = [("新鮮蔬菜", "FRESH VEGETABLES"), ("鮮果", "FRESH FRUIT"), ("海鮮", "SEAFOOD  KEEP FROZEN")][k]; f = zhfont(zh, "NotoSansTC"); fit(d, (18, 10, 124, 34), zh, f, c, 900); fit(d, (18, 64, 124, 14), en, "ArchivoBlack", c); d.rectangle([52, 88, 108, 101], fill="#4a3018"); return im
def ducks(w, h, r):
    W, H = w * 2, h * 2; im = Image.new("RGB", (W, H), "#3a2416"); d = ImageDraw.Draw(im)
    for y in range(H): f = 1 - abs(y / H - .25) * .9; d.line([(0, y), (W, y)], fill=(int(250 * f), int(196 * f), int(120 * f)))
    for x in range(0, W, 44): d.line([(x, 0), (x, H)], fill=(222, 176, 112), width=1)
    d.rectangle([0, 20, W, 30], fill="#cfd2d4")
    x = 26
    while x < W - 40:
        k = r.random(); d.line([(x, 14), (x, 62)], fill="#e8e8e8", width=5)
        if k < .55:                                                        # roast duck: neck, body, wing, legs
            cs = [(92, 32, 12), (134, 50, 18), (172, 74, 26), (205, 104, 44)]; oy = r.randrange(0, 18)
            for q, c in enumerate(cs): g = 1 - q * .22; d.line([(x, 52), (x - 4, 110 + oy)], fill=c, width=max(3, int(20 * g))); d.ellipse([x - 40 * g - q * 2, 92 + oy + 12 * q, x + 40 * g - q * 2, 230 + oy - 16 * q], fill=c)
            d.ellipse([x - 9, 44, x + 11, 64], fill=(134, 50, 18)); d.ellipse([x + 8, 128 + oy, x + 36, 196 + oy], fill=(120, 44, 16)); [d.line([(x + s * 14, 222 + oy), (x + s * 20, 262 + oy)], fill=(120, 48, 18), width=10) for s in (-1, 1)]; x += 84
        elif k < .85:                                                      # strips of barbecued pork
            for s in range(3): L = 150 + r.randrange(60); c = r.choice([(168, 32, 22), (190, 44, 26), (146, 24, 18)]); d.line([(x + s * 22 - 12, 54), (x + s * 22 - 12, 54 + L)], fill=c, width=19); d.line([(x + s * 22 - 17, 62), (x + s * 22 - 17, 40 + L)], fill=(224, 96, 60), width=4); d.line([(x + s * 22 - 6, 54 + L - 24), (x + s * 22 - 6, 54 + L)], fill=(70, 14, 10), width=6)
            x += 78
        else: d.rectangle([x - 26, 56, x + 40, 232], fill=(206, 132, 62)); d.rectangle([x - 26, 56, x + 40, 72], fill=(150, 76, 30)); [d.line([(x - 26, 84 + s * 22), (x + 40, 84 + s * 22)], fill=(236, 188, 120), width=6) for s in range(7)]; x += 86
    d.rectangle([0, H - 60, W, H], fill="#c9cdcf"); [d.rectangle([q, H - 52, q + 96, H - 14], fill=r.choice(["#7a3416", "#a5571f", "#8f2418", "#d8a04c"]), outline="#eef0f0", width=4) for q in range(12, W - 90, 112)]
    return im.resize((w, h), Image.LANCZOS)
DISH = [("叉燒飯", "BBQ Pork Rice", "10.95"), ("燒鴨飯", "Roast Duck Rice", "12.95"), ("雲吞麵", "Wonton Noodle Soup", "10.50"), ("揚州炒飯", "Yangzhou Fried Rice", "14.95"), ("乾炒牛河", "Beef Fried Ho Fun", "15.95"), ("豉油雞", "Soy Sauce Chicken", "13.95"), ("蝦餃", "Shrimp Dumplings", "7.95"), ("燒賣", "Siu Mai", "7.50"), ("腸粉", "Rice Rolls", "8.50"), ("皮蛋瘦肉粥", "Congee w/ Pork & Egg", "9.50"), ("星洲炒米", "Singapore Noodles", "15.50"), ("椒鹽豆腐", "Salt & Pepper Tofu", "14.50")]
def menu(k, r):
    im = Image.new("RGB", (240, 336), ["#c3161c", "#f6f3ea", "#ffd21f"][k]); d = ImageDraw.Draw(im); fg = ["#ffe14a", "#c3161c", "#b3151d"][k]; fit(d, (20, 8, 200, 34), "是日推介", "NotoSansTC", fg, 900)
    for i in range(6):
        zh, en, p = DISH[(i + k * 4) % 12]; x, y = 10 + (i % 2) * 113, 50 + (i // 2) * 94; d.rectangle([x, y, x + 106, y + 88], fill="#fffaf0"); d.ellipse([x + 14, y + 5, x + 92, y + 50], fill="#e8e6e0"); c = [("#8a3a16", "#f4ead0"), ("#c8781e", "#7a2c12"), ("#e8c86a", "#5a8a2a"), ("#d8a04c", "#c84a20"), ("#6a3a1a", "#d8b87a"), ("#f0e2c0", "#d8742a")][(i * 5 + k) % 6]; d.ellipse([x + 20, y + 9, x + 86, y + 46], fill=c[1])
        for _ in range(26): a, b = x + 26 + r.random() * 52, y + 13 + r.random() * 26; d.ellipse([a, b, a + 9, b + 6], fill=c[r.randrange(2)])
        fit(d, (x + 4, y + 53, 98, 16), zh, zhfont(zh, "NotoSansTC"), "#17181a", 700); fit(d, (x + 4, y + 72, 66, 9), en, "Montserrat", "#444444"); fit(d, (x + 74, y + 71, 28, 11), p, "ArchivoBlack", "#b3151d")
    return im
def dragon_mural(w, h, r, blue):                                          # an original dragon in the spirit of the BIA murals: scales along a wave, gold fins, clouds
    W, H = w * 2, h * 2; im = Image.new("RGB", (W, H), "#d9471f" if not blue else "#e9e2d0"); d = ImageDraw.Draw(im)
    for y in range(H): f = y / H; a, b = ((196, 38, 28), (244, 158, 52)) if not blue else ((238, 232, 216), (250, 206, 120)); d.line([(0, y), (W, y)], fill=tuple(int(a[i] + (b[i] - a[i]) * f) for i in range(3)))
    d.ellipse([W * .72, H * .08, W * .72 + H * .5, H * .58], fill="#ffd95a" if not blue else "#d8402a")
    def cloud(x, y, s, c):
        for i in range(5): d.ellipse([x + i * s * .7 - s, y - s * (.5 + .5 * math.sin(i * 1.7 + 1)), x + i * s * .7 + s * .4, y + s * .7], fill=c)
        for i in range(3): d.arc([x + i * s * 1.1 - s * .5, y - s * .45, x + i * s * 1.1 + s * .3, y + s * .35], 200, 520, fill="#b3341f" if not blue else "#3a6a9a", width=6)
    for i in range(9): cloud(W * (i / 8.6), H * (.82 + .1 * math.sin(i * 2.1)), H * .13, "#fff1d8" if i % 2 else "#ffd9a0")
    P = []; N = 420
    for i in range(N + 1): t = i / N; P.append((W * (.04 + .84 * t), H * (.5 + (.24 - .06 * t) * math.sin(t * 13.2 + .6)), H * (.035 + .095 * min(1, t * 3) - .015 * max(0, t - .85) / .15)))
    c0, c1, c2 = ((24, 92, 150), (70, 160, 205), "#f0b429") if blue else ((18, 110, 74), (92, 190, 110), "#ffd21f")
    for i in range(6, N, 7):
        x, y, q = P[i]; a = math.atan2(P[i][1] - P[i - 3][1], P[i][0] - P[i - 3][0]) - math.pi / 2; d.polygon([(x + math.cos(a + .25) * q * .8, y + math.sin(a + .25) * q * .8), (x + math.cos(a - .25) * q * .8, y + math.sin(a - .25) * q * .8), (x + math.cos(a - .5) * q * 1.75, y + math.sin(a - .5) * q * 1.75)], fill=c2 if blue else "#c4161c")
    for x, y, q in P: d.ellipse([x - q, y - q, x + q, y + q], fill=c0)
    for i in range(0, N, 5):
        x, y, q = P[i]; a = math.atan2(P[min(N, i + 2)][1] - P[max(0, i - 2)][1], P[min(N, i + 2)][0] - P[max(0, i - 2)][0]) + math.pi / 2
        for j in range(-2, 3): u = j * .4 + (.2 if i // 5 % 2 else 0); X, Y, s = x + math.cos(a) * q * u, y + math.sin(a) * q * u, q * .27; f = .35 + .65 * (1 - abs(u)) * r.uniform(.7, 1); d.ellipse([X - s, Y - s, X + s, Y + s], fill=tuple(int(c0[k] + (c1[k] - c0[k]) * f) for k in range(3)), outline=(12, 40, 60) if blue else (8, 54, 36), width=2)
        X, Y = x + math.cos(a) * q * .82, y + math.sin(a) * q * .82; d.ellipse([X - q * .25, Y - q * .25, X + q * .25, Y + q * .25], fill="#ffe9b0")
    for i in (120, 270):
        x, y, q = P[i]; d.line([(x, y + q * .6), (x + q * .5, y + q * 2), (x + q * 1.6, y + q * 2.2)], fill=c0, width=int(q * .55), joint="curve"); [d.line([(x + q * 1.6, y + q * 2.2), (x + q * 2.3, y + q * (1.8 + j * .5))], fill="#ffe9b0", width=8) for j in range(3)]
    x, y, q = P[-1]; q *= 1.25; d.polygon([(x - q * 1.6, y - q * .4), (x - q * 2.6, y - q * 2.1), (x - q * .7, y - q)], fill=c2); d.polygon([(x - q * 1.4, y + q * .5), (x - q * 2.5, y + q * 1.6), (x - q * .5, y + q)], fill=c2)
    d.ellipse([x - q * 1.2, y - q, x + q, y + q], fill=c0); d.rounded_rectangle([x, y - q * .62, x + q * 2.3, y + q * .1], int(q * .3), fill=c0); d.rounded_rectangle([x, y + q * .3, x + q * 1.9, y + q * .72], int(q * .2), fill=c0); d.polygon([(x + q * .2, y + q * .08), (x + q * 2.1, y + q * .08), (x + q * 1.8, y + q * .34), (x + q * .2, y + q * .34)], fill="#8c1616")
    [d.polygon([(x + q * (.5 + j * .3), y + q * .06), (x + q * (.68 + j * .3), y + q * .06), (x + q * (.59 + j * .3), y + q * .28)], fill="#ffffff") for j in range(6)]; d.ellipse([x + q * 1.85, y - q * .85, x + q * 2.4, y - q * .35], fill=c1)
    d.ellipse([x - q * .1, y - q * .75, x + q * .5, y - q * .2], fill="#ffffff"); d.ellipse([x + q * .15, y - q * .62, x + q * .42, y - q * .33], fill="#17181a"); [d.line([(x - q * .3, y - q * .8), (x - q * (1 + s * .4), y - q * (1.9 + s * .3)), (x - q * (1.9 + s * .3), y - q * (2.1 + s * .5))], fill=c2, width=int(q * .2), joint="curve") for s in (0, 1)]
    [d.line([(x + q * 2.1, y - q * .3), (x + q * 2.9, y + q * s * .7), (x + q * 3.3, y + q * s * 1.5)], fill=c2, width=6, joint="curve") for s in (-1, 1)]
    return im.resize((w, h), Image.LANCZOS)

# ------------------------------------------------------------------ what goes where
R = random.Random(280); items = []; tex = {}
def add_tex(key, fn): tex.setdefault(key, fn); return key
def clean(n): return re.sub(r"\s+", " ", re.sub("[\u3400-\u9fff\u3000-\u303f\uff00-\uffef@()/]+", " ", n)).strip()
# plain words for the businesses upstairs (dentists, travel agents, hair, accountants...): what such a sign says, no invented names
UP = [("牙科診所", "Dental"), ("旅行社", "Travel"), ("會計報稅", "Accounting"), ("髮型屋", "Hair Salon"), ("針灸中醫", "Acupuncture"), ("律師樓", "Law Office"), ("美容美甲", "Beauty"), ("地產保險", "Realty Insurance"), ("足浴按摩", "Foot Massage"), ("眼鏡", "Optical"), ("駕駛學校", "Driving School"), ("移民顧問", "Immigration"), ("武術", "Martial Arts"), ("鐘錶修理", "Watch Repair"), ("印刷", "Printing")]
KIND = dict(restaurant=["餐廳"], cafe=["奶茶", "茶"], bakery=["麵包西餅"], grocery=["超級市場", "鮮果蔬菜"], jewellery=["珠寶金行"], pharmacy=["藥房"], hair=["髮型屋"], nails=["美容"], optical=["眼鏡"], electronics=["手機電腦"], books=["書局"], gift=["禮品"], home=["廚具"], fastfood=["快餐"])
BBQ = ("New Hong Fatt BBQ", "Lan City BBQ", "Good Brother BBQ", "King's Noodle", "House Of Gourmet", "Kung Fu Beer Chinese BBQ")
FRUIT = ("Hua Sheng Supermarket", "Kai Wei Supermarket", "Duo Duo Fruit", "Hang Hing Hong Foods", "Lucky Moose Food Mart", "Sun Ming Hong", "Happy Meat Market", "Hu Chun Tang")
WARES = ("Tap Phong", "Plaiter Place", "B & J Trading", "Great Kong Trading", "Famous Canada Gift", "Asia Trading", "You & Me Canada Gifts", "Royal Canadian Gifts", "Sahar International", "Dai Dai Imports", "A & A Department", "Chinatown Dollar Mart", "B&L Department", "Tin Fei")
n = dict(blade=0, wall=0, up=0, fruit=0, wares=0, duck=0, menu=0); lastc = None
for u in sorted(U, key=lambda q: (q["z"], q["x"])):
    r = random.Random(u["seed"]); nm = u["name"]; zh = (u["sign"] or [0, 0, 0, None])[3] or "".join(CJK.findall(nm)); en = clean(nm); h, w = u["h"], u["w"]; it = dict(x=round(u["x"], 2), z=round(u["z"], 2), nx=round(u["nx"], 4), nz=round(u["nz"], 4), w=w, h=h, type=u["type"], flags=u["flags"], walk=u["walk"], name=nm, seed=u["seed"], sign=u["sign"])
    shop = any(math.hypot(u["x"] - a, u["z"] - b) < 5 for a, b in SHOPS); chain = u["t"] in ("bank", "lobby", "bigbox", "hotel", "gym", "cannabis") or bool(u["sign"] and u["sign"][0]) or bool(re.search("Dairy Queen|Rogers|Fido|Bell|chatr|Pizza Nova|Subway|LCBO|Rexall|Tim Hortons|Stüssy|Nomad|Krispy|Western Union", nm)); L = []
    zh = re.sub("多倫多華埠|加拿大", "", zh) or zh; zh = zh if all(any(ord(c) in cover[k] for k in ("NotoSansTC", "NotoSansSC")) for c in zh) else ""; zh = zh if not re.search("[\uac00-\ud7af]", zh) else ""
    ser, pal = r.random() < .35, r.choice([p for p in PAL if p != lastc]); lastc = pal; asian = bool(zh) or bool(re.search("Dragon|Ho King|Swatow|Rosewood|Sichuan|Canton|Dumpling|Noodle|Seafood|Chinese|Herb|Ginseng|Saigon|Pho |Hong|Hang|Hing|Ming|Fung|Wing|Kwang|Phat|Chau|Dai|Kim|Optical|Jewel|Trading|Fruit|Beauty|Book|Bakery|Hair|Meat|BBQ|Mart|Supermarket", nm))
    if not zh and "Seafood" in nm: zh = "海鮮酒家"
    room = h - 4.75                                                       # metres of wall above the shop front
    word = zh if zh else r.choice(KIND[u["t"]]) if asian and u["t"] in KIND else ""
    if word and not chain and room > 1.5:
        top = min(h - .35, 10.4)
        if r.random() < (.88 if zh else .55) and room > 2.2 and len(word) < 7:              # projecting sign, up to two storeys tall
            t = word; bw = r.choice([.85, 1.0, 1.15]); bh = min(top - 4.7, max(1.9, len(t) * bw * .92 + bw * .5)); bh = min(bh, 5.2); key = f"v|{t}|{en if zh else ''}|{PAL.index(pal)}|{bw}|{bh:.1f}"; add_tex(key, ("v", t, en if zh and len(en) < 24 else "", pal, bw, round(bh, 2), ser)); L.append(["blade", key, round((r.random() - .5) * w * .45, 2), 4.7 + round(r.random() * max(0, top - 4.7 - bh), 2), bw, round(bh, 2)]); n["blade"] += 1
        if r.random() < (.5 if zh else .16) and w > 3.6 and room > 1.6:    # flat sign box across the storey above
            p2 = pal if r.random() < .5 else r.choice(PAL); sw = min(w - .5, 5.6, max(2.6, len(word) * 1.0 + .6)); sh = round(min(1.3, sw * .32, room - .3), 2); key = f"h|{word}|{en}|{PAL.index(p2)}|{sw:.1f}|{sh}"; add_tex(key, ("h", word, en if len(en) < 34 else "", p2, round(sw, 2), sh, ser)); L.append(["wall", key, 0, 4.62, round(sw, 2), sh]); n["wall"] += 1
    if not chain and room > (5.4 if L else 3) and r.random() < (.45 if L else .55):    # the business upstairs
        a, b = r.choice(UP); a = a[:5]; p2 = PAL[(len(b) * 5 + len(a)) % len(PAL)]
        if len(b) % 2: bw = .8; bh = min(room - .4, len(a) * .78 + .35); add_tex(k := f"v|{a}||{PAL.index(p2)}|{bw}|{bh:.1f}", ("v", a, "", p2, bw, round(bh, 2), False)); L.append(["blade", k, round((.36 if L and L[0][2] < 0 else -.36) * w, 2), 4.8, bw, round(bh, 2)])
        else: sw = min(w - .6, 2.8); sh = .8; add_tex(k := f"h|{a}|{b}|{PAL.index(p2)}|{sw:.1f}|{sh}", ("h", a, b, p2, round(sw, 2), sh, False)); L.append(["wall", k, 0, 4.75 + (3.2 if L or room > 5.2 and r.random() < .5 else 0), round(sw, 2), sh])
        n["up"] += 1
    if not shop:
        if any(nm.startswith(k) for k in FRUIT) and u["walk"] > 2.9: L.append(["fruit"]); n["fruit"] += 1
        elif any(nm.startswith(k) for k in WARES) and u["walk"] > 2.9: L.append(["wares"]); n["wares"] += 1
        if any(nm.startswith(k) for k in BBQ): L.append(["duck"]); n["duck"] += 1
        elif u["t"] in ("restaurant", "fastfood") and asian and r.random() < .62: L.append(["menu", r.randrange(3)]); n["menu"] += 1
    if L: it["L"] = L; items.append(it)
# the two malls (names: storefront research; that they carry big signs is general knowledge, exact lettering and place are a guess)
RED = PAL[1]
extra = [["mall", add_tex("dc", ("v", "龍城商場", "Dragon City", RED, 1.9, 8.6, False)), "dragoncity"], ["mall", add_tex("dh", ("h", "龍城商場", "Dragon City", RED, 9.0, 2.6, False)), "dragoncityh"], ["mall", add_tex("cc", ("h", "文華中心", "Chinatown Centre", PAL[0], 10.0, 2.6, True)), "centre"]]
for k in KINDS: add_tex("p" + k, ("produce", k))
for i in range(len(PRICE)): add_tex(f"c{i}", ("price", i))
for i in range(3): add_tex(f"box{i}", ("carton", i)); add_tex(f"menu{i}", ("menu", i))
add_tex("duck", ("duck",)); add_tex("mural0", ("mural", False)); add_tex("mural1", ("mural", True))

# ------------------------------------------------------------------ pack the sheet
def size(t, ppm):
    k = t[0]
    if k == "v": return round(t[4] * ppm), round(t[5] * ppm)
    if k == "h": return round(t[4] * ppm * .92), round(t[5] * ppm * .92)
    return dict(produce=(128, 128), price=(128, 88), carton=(160, 112), menu=(240, 336), duck=(448, 192), mural=(1000, 300))[k]
def layout(ppm):
    L = sorted(tex, key=lambda k: -size(tex[k], ppm)[1]); x = y = row = 0; x = 12; out = {}; row = 8
    for k in L:
        w, h = size(tex[k], ppm)
        if x + w + 4 > S: x = 0; y += row + 4; row = 0
        if y + h > SH: return None
        out[k] = (x, y, w, h); x += w + 4; row = max(row, h)
    return out
ppm = 130
while not (P := layout(ppm)): ppm -= 2
sheet = Image.new("RGB", (S, SH), "#808080"); sheet.paste("#ffffff", (0, 0, 8, 8)); print([i["name"] for i in items if ["fruit"] in i["L"] or ["duck"] in i["L"]]); print(len(tex), "faces at", ppm, "px/m", n)
for k, (x, y, w, h) in P.items():
    t = tex[k]; r = random.Random(k); q = 2 if t[0] in "vh" else 1
    im = vertical(t[1], t[2], t[3], w * 2, h * 2, r, t[6]) if t[0] == "v" else horizontal(t[1], t[2], t[3], w * 2, h * 2, r, t[6]) if t[0] == "h" else produce(t[1], r) if t[0] == "produce" else price(t[1], r) if t[0] == "price" else carton(t[1], r) if t[0] == "carton" else menu(t[1], r) if t[0] == "menu" else ducks(w, h, r) if t[0] == "duck" else dragon_mural(w, h, r, t[1])
    if q == 2: im = im.resize((w, h), Image.LANCZOS)
    sheet.paste(im, (x, y)); sheet.paste(im.crop((0, h - 1, w, h)).resize((w, 2)), (x, y + h)); sheet.paste(im.crop((w - 1, 0, w, h)).resize((2, h)), (x + w, y))
O = DATA / "landmarks-hoods"; sheet.save(O / "chinatown.webp", quality=88, method=6)
(O / "chinatown.json").write_text(json.dumps(dict(size=[S, SH], uv={k: [round((x + .5) / S, 5), round((y + .5) / SH, 5), round((x + w - .5) / S, 5), round((y + h - .5) / SH, 5)] for k, (x, y, w, h) in P.items()}, bg={k: tex[k][3][0] for k in tex if tex[k][0] in "vh"}, units=items, malls=extra), ensure_ascii=False, separators=(",", ":")))
print((O / "chinatown.webp").stat().st_size, (O / "chinatown.json").stat().st_size, "bytes;", len(items), "units dressed")
