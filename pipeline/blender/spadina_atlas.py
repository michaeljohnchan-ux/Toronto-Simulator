"""Lettering, posters, curtains and blinds of the Blender-built Spadina row (401-409). All drawn here; fonts are SIL OFL 1.1.
   python spadina_atlas.py <font dir> <out dir>   -> atlas.png, atlas.json {name: [u0, v0(top), u1, v1(bottom)]}"""
import json, random, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
FD, OUT = Path(sys.argv[1]), Path(sys.argv[2]); S, SH = 2048, 3072; A = Image.new("RGBA", (S, SH), (24, 24, 26, 255)); UV = {}; pen = [4, 4, 0]; random.seed(405)
F = lambda n, s: ImageFont.truetype(str(FD / f"{n}.ttf"), s)
def put(name, im):
    w, h = im.size
    if pen[0] + w + 4 > S: pen[0] = 4; pen[1] += pen[2] + 8; pen[2] = 0
    assert pen[1] + h < SH, name
    A.paste(im, (pen[0], pen[1])); UV[name] = [(pen[0] + .5) / S, (pen[1] + .5) / SH, (pen[0] + w - .5) / S, (pen[1] + h - .5) / SH]; pen[0] += w + 8; pen[2] = max(pen[2], h)
def fit(d, x, y, t, font, size, fill, maxw, anchor="lm", stroke=0, sf=None):
    f = F(font, size)
    while d.textlength(t, font=f) > maxw: size -= 1; f = F(font, size)
    d.text((x, y), t, font=f, fill=fill, anchor=anchor, stroke_width=stroke, stroke_fill=sf); return d.textlength(t, font=f)
def slant(im, k=.2):
    w, h = im.size; return im.transform((w, h), Image.AFFINE, (1, k, -k * h / 2, 0, 1, 0), Image.BICUBIC)

im = Image.new("RGB", (1020, 204), (13, 13, 14)); d = ImageDraw.Draw(im); d.rectangle((3, 3, 1016, 200), outline=(196, 198, 196), width=4)          # Tasty's
d.ellipse((58, 30, 230, 176), fill=(236, 170, 40)); d.ellipse((58, 74, 230, 220), fill=(13, 13, 14)); d.ellipse((160, 24, 226, 78), fill=(247, 206, 74))
d.text((142, 104), "Tasty", font=F("Lobster", 76), fill=(247, 206, 74), anchor="mm", stroke_width=7, stroke_fill=(190, 40, 28)); d.text((146, 152), "Caribbean", font=F("Lobster", 25), fill=(245, 238, 220), anchor="mm"); d.text((146, 176), "Restaurant", font=F("Montserrat", 14), fill=(245, 238, 220), anchor="mm")
t = Image.new("RGB", (740, 196), (13, 13, 14)); q = ImageDraw.Draw(t); fit(q, 30, 60, "Tasty's Restaurant", "ArchivoBlack", 74, (240, 240, 238), 690); fit(q, 716, 120, "& catering", "ArchivoBlack", 36, (240, 240, 238), 300, "rm"); fit(q, 716, 166, "tastyscaribbean.com", "ArchivoBlack", 38, (240, 240, 238), 460, "rm"); im.paste(slant(t).crop((26, 6, 730, 188)), (300, 10)); put("tasty", im)

im = Image.new("RGB", (940, 236), (15, 14, 15)); d = ImageDraw.Draw(im)                                                                                   # Spicy Incredibowl
d.arc((120, 14, 326, 220), 60, 320, fill=(204, 32, 34), width=20); d.pieslice((132, 120, 314, 222), 10, 170, fill=(168, 24, 28))
for k, (c, x, y) in enumerate((("麻", 180, 78), ("辣", 262, 128))): d.text((x, y), c, font=F("NotoSansTC", 98), fill=(236, 232, 226), anchor="mm", stroke_width=3, stroke_fill=(15, 14, 15))
d.polygon([(300, 92), (330, 76), (322, 104)], fill=(52, 140, 60)); fit(d, 352, 186, "Spicy Incredibowl", "Montserrat", 50, (208, 30, 32), 380, stroke=2, sf=(208, 30, 32)); put("incred", im)

im = Image.new("RGB", (940, 236), (17, 17, 18)); d = ImageDraw.Draw(im); d.ellipse((60, 58, 180, 178), fill=(230, 230, 226)); d.ellipse((104, 102, 136, 134), fill=(17, 17, 18)); d.ellipse((76, 74, 164, 162), outline=(17, 17, 18), width=3); fit(d, 210, 118, "PLAY DE RECORD", "Oswald", 96, (232, 232, 228), 680); put("playde", im)
im = Image.new("RGB", (940, 236), (20, 22, 25)); d = ImageDraw.Draw(im); d.ellipse((640, 30, 720, 110), outline=(226, 190, 60), width=8); fit(d, 90, 120, "J HAIR SALON", "Poppins", 92, (228, 230, 232), 520); d.text((760, 126), "髮型屋", font=F("NotoSansTC", 58), fill=(228, 230, 232), anchor="lm"); put("jhair", im)
im = Image.new("RGB", (1020, 150), (38, 32, 30)); d = ImageDraw.Draw(im); g = (214, 178, 74); fit(d, 510, 58, "GOLDEN IRON", "Anton", 104, g, 640, "mm"); d.text((510, 126), " ".join("TATTOO STUDIO"), font=F("Oswald", 32), fill=g, anchor="mm"); put("golden", im)

def pane(name, fn, w=250, h=330): im = Image.new("RGB", (w, h), (22, 25, 28)); fn(im, ImageDraw.Draw(im)); put(name, im)
def curtain(base, gap=0, dim=1.):
    def f(im, d):
        w, h = im.size; x = 0; ph = random.random() * 6
        import math
        while x < w:
            s = .72 + .2 * math.sin(x / 6.5 + ph) + .1 * math.sin(x / 2.7 + ph * 2)
            if gap and abs(x - w * .52) < gap * w / 2: x += 1; continue
            for y in range(h): pass
            d.line((x, 0, x, h), fill=tuple(int(c * s * dim) for c in base)); x += 1
        sh = Image.linear_gradient("L").resize((w, h)); im.paste(Image.composite(im, Image.new("RGB", (w, h), (30, 32, 36)), sh.point(lambda v: 120 + v // 2)))
    return f
def blinds(im, d):
    w, h = im.size; d.rectangle((0, 0, w, h), fill=(176, 178, 174)); [d.rectangle((0, y, w, y + 2), fill=(118, 121, 120)) for y in range(0, h, 11)]; [d.line((x, 0, x, h), fill=(205, 206, 200), width=1) for x in (40, w - 40)]
def room(im, d):
    w, h = im.size; d.rectangle((0, 0, w, h), fill=(30, 33, 37)); d.rectangle((0, 0, w, 60), fill=(52, 54, 56)); d.polygon([(0, 0), (60, 60), (60, 250), (0, h)], fill=(40, 41, 43)); d.rectangle((60, 60, w - 50, 250), fill=(46, 45, 44)); d.rectangle((90, 100, 150, 180), fill=(78, 70, 60)); d.ellipse((160, 20, 200, 44), fill=(150, 140, 118))
def shade(im, d): w, h = im.size; d.rectangle((0, 0, w, int(h * .58)), fill=(196, 199, 200)); d.rectangle((0, int(h * .58), w, int(h * .6)), fill=(140, 143, 146)); [d.line((0, y, w, y), fill=(188, 191, 192)) for y in range(0, int(h * .58), 44)]
pane("curtain", curtain((206, 208, 214))); pane("curtain2", curtain((192, 190, 178), .3)); pane("curtain3", curtain((170, 178, 196), .12)); pane("blinds", blinds); pane("room", room); pane("shade", shade)

im = Image.new("RGB", (150, 214), (238, 238, 234)); d = ImageDraw.Draw(im); d.text((75, 26), "WE ARE", font=F("Oswald", 32), fill=(40, 60, 58), anchor="mm"); d.text((75, 70), "OPEN", font=F("Anton", 56), fill=(206, 40, 52), anchor="mm"); d.text((75, 118), "FOR PICK UP", font=F("Oswald", 23), fill=(40, 60, 58), anchor="mm"); d.text((75, 146), "& DELIVERY", font=F("Oswald", 23), fill=(40, 60, 58), anchor="mm"); d.rectangle((0, 178, 150, 214), fill=(30, 84, 78)); put("open", im)
im = Image.new("RGB", (170, 214), (238, 194, 66)); d = ImageDraw.Draw(im); d.text((85, 18), "MENU", font=F("Oswald", 22), fill=(150, 30, 20), anchor="mm")
for i in range(15): x, y = 10 + i % 3 * 52, 34 + i // 3 * 35; d.ellipse((x + 5, y + 2, x + 40, y + 24), fill=random.choice([(168, 70, 30), (196, 116, 44), (120, 60, 34), (206, 84, 46)])); d.rectangle((x + 4, y + 27, x + 42, y + 29), fill=(120, 50, 20))
put("menu", im)
im = Image.new("RGB", (150, 214), (44, 30, 26)); d = ImageDraw.Draw(im); [d.rectangle((8, 8 + i * 51, 142, 52 + i * 51), fill=random.choice([(150, 62, 30), (198, 132, 52), (92, 112, 44), (176, 44, 36)])) for i in range(4)]; [d.rectangle((14, 42 + i * 51, 90, 46 + i * 51), fill=(236, 226, 200)) for i in range(4)]; put("food", im)
def label(name, cols, rows):                                                                                                                             # delivery and card stickers, no brand marks
    im = Image.new("RGBA", (120, 214), (150, 150, 150, 0)); d = ImageDraw.Draw(im); y = 6
    for i in range(rows): h = random.randint(16, 30); x = random.randint(2, 30); w = random.randint(50, 84); c = random.choice(cols); d.rounded_rectangle((x, y, x + w, y + h), 4, fill=c); d.rectangle((x + 8, y + h // 2 - 2, x + w - 10, y + h // 2 + 1), fill=(245, 245, 245, 255) if sum(c) < 520 else (40, 60, 110)); y += h + random.randint(4, 14)
    put(name, im)
label("stick1", [(44, 120, 196), (232, 236, 240), (30, 88, 160), (200, 46, 46)], 7); label("stick2", [(206, 44, 44), (240, 240, 236), (62, 134, 72), (44, 120, 196)], 6)
for n in ("401", "403", "405", "407", "409"): im = Image.new("RGB", (110, 52), (24, 26, 26)); ImageDraw.Draw(im).text((55, 25), n, font=F("Montserrat", 38), fill=(214, 205, 176), anchor="mm"); put("n" + n, im)
im = Image.new("RGB", (190, 120), (176, 178, 176)); d = ImageDraw.Draw(im); [d.rectangle((6, y, 126, y + 3), fill=(98, 100, 100)) for y in range(8, 112, 9)]; d.rectangle((132, 8, 184, 112), fill=(158, 160, 158)); d.ellipse((146, 20, 170, 44), fill=(80, 82, 82)); d.ellipse((146, 60, 170, 84), fill=(80, 82, 82)); put("ac", im)
im = Image.new("RGB", (160, 160), (30, 30, 32)); d = ImageDraw.Draw(im); d.ellipse((2, 2, 157, 157), fill=(226, 224, 214), outline=(28, 28, 30), width=8); d.text((80, 66), "髮型", font=F("NotoSansTC", 46), fill=(28, 28, 30), anchor="mm"); d.text((80, 112), "HAIR", font=F("Cinzel", 30), fill=(28, 28, 30), anchor="mm"); put("round", im)

# ---- 421 and 425 (append only: earlier pieces keep their places)
im = Image.new("RGB", (1180, 196), (24, 78, 48)); d = ImageDraw.Draw(im); d.rectangle((12, 12, 1167, 183), outline=(232, 226, 200), width=4); d.rounded_rectangle((150, 26, 1154, 169), 18, fill=(178, 28, 30), outline=(232, 226, 200), width=4); d.pieslice((96, 26, 216, 169), 90, 270, fill=(178, 28, 30), outline=(232, 226, 200), width=4); d.rectangle((158, 32, 230, 163), fill=(178, 28, 30))
for i, (x, y) in enumerate(((44, 40), (66, 58), (40, 78), (64, 98), (42, 120), (66, 140), (46, 158), (84, 44), (84, 150))): d.ellipse((x - 12, y - 11, x + 12, y + 11), fill=(206, 40, 34)); d.ellipse((x - 6, y - 5, x + 6, y + 5), fill=(240, 190, 60)); d.line((x, y, x + 14, y + 12), fill=(214, 186, 90), width=3)
gold = (236, 196, 78); fit(d, 660, 72, "Mother's Dumplings", "Fredoka", 84, gold, 860, "mm", 2, (92, 14, 14)); d.text((660, 132), "媽 媽 餃 子 館", font=F("CJK", 54), fill=gold, anchor="mm", stroke_width=2, stroke_fill=(92, 14, 14)); put("mothers", im)
im = Image.new("RGB", (420, 84), (150, 24, 26)); d = ImageDraw.Draw(im); d.text((210, 26), "媽媽餃子館", font=F("CJK", 40), fill=gold, anchor="mm"); fit(d, 210, 64, "Mother's Dumplings", "Fredoka", 28, gold, 380, "mm"); put("mothers2", im)
im = Image.new("RGB", (930, 176), (176, 26, 28)); d = ImageDraw.Draw(im); d.rectangle((5, 5, 924, 170), outline=(226, 190, 84), width=4); fit(d, 465, 62, "LUCKY'S TRADING CO. LTD.", "AlfaSlabOne", 78, gold, 880, "mm"); fit(d, 465, 132, "425-427 SPADINA AVE.   IMPORTER & WHOLESALE", "AlfaSlabOne", 34, (246, 242, 230), 860, "mm"); put("lucky", im)
im = Image.new("RGB", (430, 176), (170, 24, 26)); d = ImageDraw.Draw(im); d.rectangle((5, 5, 424, 170), outline=(226, 190, 84), width=4); fit(d, 215, 34, "IMPORTER & WHOLESALE", "AlfaSlabOne", 30, gold, 390, "mm"); fit(d, 215, 84, "SOUVENIRS, TOYS", "AlfaSlabOne", 40, (246, 242, 230), 390, "mm"); fit(d, 215, 134, "CLOCKS, GIFTS", "AlfaSlabOne", 40, (246, 242, 230), 390, "mm"); put("lucky2", im)
im = Image.new("RGB", (150, 76), (244, 242, 238)); d = ImageDraw.Draw(im); d.rectangle((0, 0, 37, 76), fill=(206, 26, 38)); d.rectangle((112, 0, 150, 76), fill=(206, 26, 38)); d.polygon([(75 + a, 38 + b) for a, b in ((0, -26), (5, -17), (11, -20), (8, -6), (17, -13), (19, -8), (27, -9), (23, 1), (26, 4), (12, 14), (13, 19), (1, 17), (1, 27), (-1, 27), (-1, 17), (-13, 19), (-12, 14), (-26, 4), (-23, 1), (-27, -9), (-19, -8), (-17, -13), (-8, -6), (-11, -20), (-5, -17))], fill=(206, 26, 38)); put("flag", im)
im = Image.new("RGB", (560, 90), (226, 222, 212)); d = ImageDraw.Draw(im)                                                                                    # row of dish pictures standing in the window
for i in range(7): x = 4 + i * 80; d.rectangle((x, 6, x + 70, 84), fill=random.choice([(210, 226, 232), (240, 236, 222), (238, 210, 150), (196, 222, 214)])); d.ellipse((x + 10, 20, x + 60, 60), fill=(238, 236, 230)); [d.ellipse((x + 16 + k * 9, 28 + (k % 2) * 8, x + 30 + k * 9, 42 + (k % 2) * 8), fill=random.choice([(222, 190, 140), (200, 140, 80), (226, 204, 170)])) for k in range(4)]; d.rectangle((x + 8, 68, x + 62, 73), fill=(90, 90, 96))
put("dishes", im)
im = Image.new("RGBA", (190, 90), (120, 30, 20, 0)); d = ImageDraw.Draw(im); d.ellipse((4, 4, 185, 85), outline=(236, 60, 50, 255), width=7); d.text((95, 44), "OPEN", font=F("Fredoka", 50), fill=(70, 220, 110, 255), anchor="mm"); put("neon", im)
im = Image.new("RGB", (150, 130), (228, 184, 70)); d = ImageDraw.Draw(im); d.text((75, 24), "LIVE", font=F("ArchivoBlack", 34), fill=(120, 30, 20), anchor="mm"); [d.rectangle((14, 52 + i * 16, 136, 60 + i * 16), fill=(90, 60, 30)) for i in range(4)]; put("notice", im)
im = Image.new("RGB", (120, 60), (66, 44, 34)); ImageDraw.Draw(im).text((60, 29), "423", font=F("AlfaSlabOne", 40), fill=(222, 196, 120), anchor="mm"); put("n423", im)
im = Image.new("RGB", (300, 200), (58, 48, 40)); d = ImageDraw.Draw(im)                                                                                      # crowded souvenir shelves
for r in range(4):
    d.rectangle((0, 46 + r * 50, 300, 50 + r * 50), fill=(150, 130, 100)); x = 4
    while x < 288: w = random.randint(10, 24); h = random.randint(16, 40); d.rounded_rectangle((x, 46 + r * 50 - h, x + w, 46 + r * 50), 4, fill=random.choice([(204, 40, 40), (232, 228, 216), (190, 150, 70), (70, 110, 80), (60, 80, 120), (220, 120, 60), (150, 40, 60)])); x += w + 3
put("wares", im)

# ---- 474 Spadina
im = Image.new("RGB", (250, 120)); d = ImageDraw.Draw(im); [d.line((0, y, 250, y), fill=(int(92 + 14 * (1 - y / 120)), int(178 + 14 * (1 - y / 120)), int(184 + 14 * (1 - y / 120)))) for y in range(120)]; put("turq", im)
im = Image.new("RGBA", (190, 200), (70, 74, 78, 0)); d = ImageDraw.Draw(im); d.rounded_rectangle((2, 2, 187, 130), 10, fill=(66, 70, 74, 255)); d.pieslice((2, 20, 187, 197), 0, 180, fill=(66, 70, 74, 255)); d.rectangle((2, 90, 187, 118), fill=(66, 70, 74, 255)); d.text((95, 52), "OPEN", font=F("Poppins", 52), fill=(240, 244, 244, 255), anchor="mm"); d.text((95, 112), "LATE", font=F("Poppins", 52), fill=(240, 244, 244, 255), anchor="mm"); put("late", im)
im = Image.new("RGB", (520, 90), (60, 180, 192)); d = ImageDraw.Draw(im); d.rounded_rectangle((60, 10, 170, 80), 8, fill=(66, 70, 74)); d.text((115, 30), "OPEN", font=F("Poppins", 26), fill=(240, 244, 244), anchor="mm"); d.text((115, 58), "LATE", font=F("Poppins", 26), fill=(240, 244, 244), anchor="mm"); d.text((330, 44), "Rexall", font=F("Poppins", 66), fill=(246, 250, 250), anchor="mm"); put("rexstrip", im)
im = Image.new("RGB", (560, 230), (22, 40, 86)); d = ImageDraw.Draw(im); [d.rectangle((i * 28, 230 - h, i * 28 + 24, 230), fill=(12, 20, 44)) for i, h in enumerate((60, 84, 50, 110, 76, 132, 96, 70, 120, 88, 58, 102, 140, 74, 90, 64, 112, 80, 54, 96))]; d.polygon([(402, 230), (408, 60), (412, 20), (416, 60), (422, 230)], fill=(12, 20, 44)); d.ellipse((398, 66, 426, 82), fill=(12, 20, 44)); d.ellipse((470, 24, 530, 84), fill=(238, 214, 150)); d.text((206, 64), "GOOD NIGHT, TORONTO", font=F("Oswald", 36), fill=(240, 236, 222), anchor="mm"); put("billboard", im)
im = Image.new("RGB", (300, 200), (236, 238, 236)); d = ImageDraw.Draw(im)
for r in range(4):
    x = 2
    while x < 294: w = random.randint(8, 16); n = random.randint(1, 4); h = random.randint(22, 40); c = random.choice([(44, 150, 170), (236, 240, 240), (220, 70, 60), (240, 196, 70), (80, 120, 190), (120, 170, 90), (230, 150, 180)]); [d.rectangle((x + i * w, 46 + r * 50 - h, x + i * w + w - 2, 46 + r * 50), fill=c) for i in range(n) if x + i * w < 294]; x += w * n + 2
    d.rectangle((0, 46 + r * 50, 300, 50 + r * 50), fill=(196, 200, 200))
put("drugs", im)
put("white", Image.new("RGB", (16, 16), (255, 255, 255)))                                                                       # for raised letters that light up at night

# ---- College Street, both sides of Spadina (append only)
place, LATER = put, []; put = lambda name, im: LATER.append((name, im))                                                          # collected, then laid out tallest first
def tag(name, w, h, word, font, size, fill, line, back=None, skew=.18, shade=None):                                          # own graffiti lettering on a clear ground
    im = Image.new("RGBA", (w, h), (*fill, 0)); d = ImageDraw.Draw(im); f = F(font, size); W = d.textlength(word, font=f)
    while W > w * .86: size -= 2; f = F(font, size); W = d.textlength(word, font=f)
    if back: d.text((w / 2, h / 2), word, font=f, fill=(*back, 255), anchor="mm", stroke_width=size // 6, stroke_fill=(*back, 255))
    if shade: d.text((w / 2 + 6, h / 2 + 7), word, font=f, fill=(*shade, 255), anchor="mm", stroke_width=size // 12, stroke_fill=(*shade, 255))
    d.text((w / 2, h / 2), word, font=f, fill=(*fill, 255), anchor="mm", stroke_width=max(2, size // 18), stroke_fill=(*line, 255)); [d.line((random.randint(0, w), random.randint(h // 2, h - 8), random.randint(0, w), random.randint(h // 2, h - 8)), fill=(*line, 255), width=4) for _ in range(2)]; put(name, slant(im, skew))
CRIT = ["0001000001000", "0000100010000", "0001111111000", "0011011101100", "0111111111110", "0101111111010", "0101000001010", "0000110110000"]
def critter(d, x, y, q, col, edge):                                                                                          # an arcade creature of our own
    P = [(i, j) for j, r in enumerate(CRIT) for i, c in enumerate(r) if c == "1"]; [d.rectangle((x + i * q - 4, y + j * q - 4, x + i * q + q + 3, y + j * q + q + 3), fill=edge) for i, j in P]; [d.rectangle((x + i * q, y + j * q, x + i * q + q - 1, y + j * q + q - 1), fill=tuple(max(0, min(255, c + random.randint(-16, 16))) for c in col)) for i, j in P]
im = Image.new("RGB", (640, 490), (22, 23, 27)); d = ImageDraw.Draw(im); cx, cy = 318, 150                                   # arcade bar: a tunnel of pink light in a wall of broken slabs
for _ in range(150): x, y = random.randint(0, 640), random.randint(0, 490); r = random.randint(10, 34); q = random.randint(26, 74); d.polygon([(x + random.randint(-r, r), y + random.randint(-r, r)) for _ in range(4)], fill=(q, q + 3, q + 8), outline=(8, 8, 10))
d.polygon([(130, 20), (300, 4), (500, 14), (560, 140), (520, 260), (330, 310), (150, 290), (84, 150)], fill=(12, 11, 16)); pk = (226, 176, 204)
for t in (1., .74, .53): d.rectangle((cx - 190 * t, cy - 128 * t, cx + 190 * t, cy + 128 * t), outline=pk, width=int(9 * t + 1))
for i in range(5): u = -1 + i / 2; [d.line((cx + 200 * u, cy + v * 140, cx + 70 * u, cy + v * 50), fill=pk, width=6) for v in (-1, 1)]; [d.line((cx + v * 200, cy + 140 * u, cx + v * 70, cy + 50 * u), fill=pk, width=6) for v in (-1, 1)]
d.line((470, 250, 570, 190), fill=(90, 230, 120), width=6); d.line((400, 280, 480, 330), fill=(90, 230, 120), width=6); d.line((150, 70, 190, 140), fill=(70, 150, 240), width=6); d.rectangle((234, 98, 402, 190), fill=(14, 14, 16)); d.text((318, 115), "FREEPLAY", font=F("Oswald", 22), fill=(190, 190, 196), anchor="mm"); d.text((318, 143), "ARCADE BAR", font=F("ArchivoBlack", 20), fill=(240, 240, 240), anchor="mm"); d.text((318, 169), "2 FLOORS OF FUN", font=F("ArchivoBlack", 15), fill=(240, 240, 240), anchor="mm")
critter(d, 456, 26, 12, (196, 92, 146), (236, 226, 234)); critter(d, 127, 262, 9, (54, 176, 150), (214, 236, 230)); d.text((190, 440), "300", font=F("AlfaSlabOne", 44), fill=(74, 78, 78), anchor="mm"); put("arcade", im)
im = Image.new("RGB", (740, 190), (13, 11, 10)); d = ImageDraw.Draw(im); g = (226, 156, 40); d.rectangle((3, 3, 736, 186), outline=(196, 132, 40), width=4)                                              # BauZza: a bun and two words
d.ellipse((34, 52, 168, 156), outline=g, width=8); d.arc((92, 84, 150, 136), 20, 300, fill=g, width=7); [d.line((100, 56, 100 + a, 26), fill=g, width=6) for a in (-26, -9, 9, 26)]
fit(d, 440, 122, "BauZza BauZza", "Lobster", 92, g, 480, "mm"); d.text((440, 50), "包 子 包 子", font=F("NotoSansTC", 50), fill=g, anchor="mm"); d.text((640, 168), "298 college St", font=F("Oswald", 18), fill=g, anchor="mm"); put("bauzza", im)
im = Image.new("RGB", (560, 120), (24, 25, 28)); d = ImageDraw.Draw(im)                                                       # iTech Mobile
import math as _m
d.ellipse((24, 24, 96, 96), fill=(206, 52, 40)); [d.rectangle((60 + 38 * _m.cos(a) - 7, 60 + 38 * _m.sin(a) - 7, 60 + 38 * _m.cos(a) + 7, 60 + 38 * _m.sin(a) + 7), fill=(206, 52, 40)) for a in [i * _m.pi / 4 for i in range(8)]]; d.ellipse((40, 40, 80, 80), fill=(24, 25, 28)); d.line((46, 46, 74, 74), fill=(236, 236, 236), width=6); d.line((74, 46, 46, 74), fill=(236, 236, 236), width=6)
d.text((112, 56), "iTech", font=F("Montserrat", 66), fill=(52, 128, 206), anchor="lm"); d.text((334, 62), "Mobile", font=F("ArchivoBlack", 48), fill=(196, 200, 204), anchor="lm"); d.text((116, 104), "296 College St", font=F("Montserrat", 15), fill=(230, 230, 230), anchor="lm"); put("itech", im)
im = Image.new("RGB", (420, 120), (30, 36, 44)); d = ImageDraw.Draw(im); [d.polygon([(96, 8 + i), (150 - i, 58), (96, 112 - i), (42 + i, 58)], fill=(110 + i * 2, 176 + i, 150 - i)) for i in range(0, 46, 3)]; d.text((96, 60), "VR", font=F("ArchivoBlack", 42), fill=(176, 206, 90), anchor="mm"); d.text((140, 62), "PLAYIN", font=F("ArchivoBlack", 50), fill=(46, 128, 232), anchor="lm"); put("vrplay", im)
im = Image.new("RGB", (620, 160), (196, 34, 34)); d = ImageDraw.Draw(im); [d.line((0, y, 620, y), fill=(160, 24, 26), width=3) for y in range(10, 160, 20)]; y0 = (238, 196, 66)                     # hardware store: a house in a yellow frame, own drawing
d.rounded_rectangle((20, 12, 156, 148), 20, fill=y0); d.rounded_rectangle((32, 24, 144, 136), 12, fill=(196, 34, 34)); d.polygon([(88, 34), (136, 78), (122, 78), (122, 124), (100, 124), (100, 92), (76, 92), (76, 124), (54, 124), (54, 78), (40, 78)], fill=(246, 244, 238)); d.text((176, 50), "Home", font=F("AlfaSlabOne", 84), fill=(246, 244, 238), anchor="lm"); fit(d, 178, 118, "hardware", "AlfaSlabOne", 62, y0, 420, "lm"); put("homehw", im)
im = Image.new("RGB", (800, 132), (24, 138, 98)); d = ImageDraw.Draw(im); d.rounded_rectangle((28, 28, 92, 100), 24, outline=(244, 248, 244), width=7); d.line((46, 98, 60, 66), fill=(244, 248, 244), width=7); d.line((74, 98, 60, 66), fill=(244, 248, 244), width=7)
x = 108 + fit(d, 108, 62, "college street ", "Lobster", 80, (244, 248, 244), 420); fit(d, x, 62, "DENTAL.ca", "Oswald", 78, (244, 248, 244), 280); put("dental", im)
im = Image.new("RGB", (540, 220)); d = ImageDraw.Draw(im); [d.line((x, 0, x, 220), fill=(int(214 - 150 * x / 540), int(232 - 44 * x / 540), int(232 - 176 * x / 540))) for x in range(540)]                                        # window: a drawn smile, no photograph
T = [(60, 60), (90, 40), (120, 52), (150, 40), (180, 60), (184, 104), (166, 184), (146, 184), (134, 134), (106, 134), (94, 184), (74, 184), (56, 104)]; d.polygon(T, fill=(252, 253, 252)); d.line(T + T[:2], fill=(180, 206, 214), width=6, joint="curve"); d.arc((92, 70, 148, 112), 20, 160, fill=(40, 120, 110), width=6)
d.rectangle((262, 66, 344, 142), fill=(244, 248, 250)); d.text((303, 92), "CDCP", font=F("ArchivoBlack", 24), fill=(28, 88, 160), anchor="mm"); d.rectangle((270, 118, 336, 132), fill=(28, 88, 160)); d.text((368, 72), "college street", font=F("Lobster", 27), fill=(255, 255, 255), anchor="lm"); d.text((368, 102), "DENTAL.CA", font=F("Oswald", 32), fill=(255, 255, 255), anchor="lm"); d.text((368, 160), "new patients welcome", font=F("Montserrat", 14), fill=(255, 255, 255), anchor="lm"); put("smile", im)
im = Image.new("RGB", (300, 150), (20, 22, 22)); d = ImageDraw.Draw(im); d.rectangle((4, 4, 230, 56), fill=(20, 104, 64)); d.text((117, 30), "Net Plaza", font=F("Lobster", 40), fill=(236, 240, 230), anchor="mm"); d.rectangle((60, 64, 228, 144), fill=(20, 104, 64)); d.text((68, 86), "Copy &", font=F("Lobster", 32), fill=(236, 240, 230), anchor="lm"); d.text((68, 122), "Print", font=F("Lobster", 34), fill=(236, 240, 230), anchor="lm"); d.text((236, 90), "comic", font=F("Montserrat", 19), fill=(236, 240, 230), anchor="lm"); d.text((236, 118), "library", font=F("Montserrat", 19), fill=(236, 240, 230), anchor="lm"); d.text((266, 32), "267", font=F("Oswald", 38), fill=(240, 240, 240), anchor="mm"); put("netplaza", im)
im = Image.new("RGB", (230, 110), (240, 240, 236)); d = ImageDraw.Draw(im); [d.line(p, fill=(16, 16, 18), width=9, joint="curve") for p in ([(20, 88), (34, 22), (56, 66), (80, 18), (92, 84)], [(104, 86), (128, 26), (150, 84)], [(110, 62), (146, 58)], [(164, 26), (212, 88)], [(214, 22), (164, 92)])]; put("max", im)
im = Image.new("RGB", (190, 210), (62, 30, 96)); d = ImageDraw.Draw(im); d.ellipse((24, 92, 166, 196), fill=(196, 92, 34)); [d.ellipse((x, y, x + 34, y + 26), fill=c) for x, y, c in ((50, 100, (236, 190, 70)), (92, 112, (96, 150, 52)), (70, 140, (190, 50, 34)), (112, 146, (240, 214, 130)))]; d.text((95, 34), "CRUNCHY", font=F("ArchivoBlack", 30), fill=(248, 242, 250), anchor="mm"); d.text((95, 68), "BUFFALO", font=F("ArchivoBlack", 30), fill=(238, 120, 190), anchor="mm"); put("taco", im)
im = Image.new("RGB", (250, 330), (232, 208, 160)); d = ImageDraw.Draw(im); d.rectangle((0, 0, 250, 120), fill=(210, 196, 164)); [d.polygon([(125 + (x - 125) * (1 + y / 60), 4 + y), (125 + (x + 34 - 125) * (1 + y / 60), 4 + y), (125 + (x + 34 - 125) * (1 + y / 60), 12 + y), (125 + (x - 125) * (1 + y / 60), 12 + y)], fill=(255, 252, 238)) for y in range(6, 110, 22) for x in range(-20, 260, 64)]   # reading room: lamps above, shelves below
for r in range(3):
    y = 216 + r * 38; d.rectangle((0, y + 28, 250, y + 34), fill=(120, 84, 50)); x = 0
    while x < 250: w = random.randint(4, 9); h = random.randint(16, 27); d.rectangle((x, y + 28 - h, x + w - 1, y + 28), fill=random.choice([(150, 50, 40), (50, 90, 130), (200, 180, 140), (70, 110, 80), (90, 70, 100), (210, 140, 60), (230, 226, 214)])); x += w
d.rectangle((0, 180, 250, 206), fill=(196, 170, 124)); put("reading", im)
im = Image.new("RGB", (300, 240), (150, 112, 78)); d = ImageDraw.Draw(im)                                                      # bazaar: pigeonholes full of ceramics and curios
for i in range(6):
    for j in range(5): x, y = 4 + i * 50, 4 + j * 48; d.rectangle((x, y, x + 44, y + 42), fill=random.choice([(226, 208, 172), (214, 190, 150), (238, 224, 196)])); c = random.choice([(60, 130, 150), (206, 60, 50), (236, 180, 60), (240, 240, 232), (90, 130, 80), (180, 110, 150), (40, 60, 90)]); w = random.randint(12, 30); h = random.randint(16, 34); (d.ellipse if random.random() < .5 else d.rectangle)((x + 22 - w // 2, y + 42 - h, x + 22 + w // 2, y + 42), fill=c)
put("curios", im)
im = Image.new("RGB", (450, 190), (238, 150, 170)); d = ImageDraw.Draw(im); [d.rectangle((x, 130, x + 16, 190), fill=(150, 30, 60)) for x in range(0, 450, 34)]                                         # flower truck
for _ in range(17):
    x, y, r = random.randint(20, 430), random.randint(16, 130), random.randint(20, 42); c = random.choice([(250, 206, 80), (240, 110, 60), (206, 40, 90), (252, 236, 200), (244, 160, 60)]); [d.ellipse((x + r * .75 * _m.cos(a) - r * .5, y + r * .75 * _m.sin(a) - r * .5, x + r * .75 * _m.cos(a) + r * .5, y + r * .75 * _m.sin(a) + r * .5), fill=c, outline=(110, 30, 40)) for a in [i * _m.tau / 6 for i in range(6)]]; d.ellipse((x - r * .32, y - r * .32, x + r * .32, y + r * .32), fill=(120, 50, 30))
put("flowers", im)
im = Image.new("RGBA", (360, 300), (120, 60, 90, 0)); d = ImageDraw.Draw(im)                                                    # garden painted on the brick
for _ in range(15):
    x, y, r = random.randint(40, 320), random.randint(50, 270), random.randint(18, 40); d.line((x, y, x + random.randint(-20, 20), 299), fill=(60, 130, 80, 255), width=7); c = random.choice([(222, 90, 150), (240, 170, 70), (150, 100, 190), (236, 210, 90)]); [d.ellipse((x + r * .7 * _m.cos(a) - r * .5, y + r * .7 * _m.sin(a) - r * .5, x + r * .7 * _m.cos(a) + r * .5, y + r * .7 * _m.sin(a) + r * .5), fill=(*c, 255), outline=(70, 30, 60, 255)) for a in [i * _m.tau / 5 for i in range(5)]]; d.ellipse((x - r * .3, y - r * .3, x + r * .3, y + r * .3), fill=(90, 40, 60, 255))
put("garden", im)
tag("tag1", 420, 170, "SOLVE", "Fredoka", 150, (236, 238, 240), (20, 20, 24), (120, 116, 140)); tag("tag2", 420, 170, "KOMA", "ArchivoBlack", 130, (238, 240, 242), (18, 18, 22), None, .24, (90, 94, 110)); tag("tag3", 420, 190, "VEGA", "Fredoka", 170, (90, 190, 214), (24, 26, 40), (214, 60, 40), .15); tag("tag4", 300, 110, "Zeno", "Lobster", 110, (226, 228, 230), (226, 228, 230)); tag("tag5", 420, 150, "MURK", "AlfaSlabOne", 130, (22, 22, 26), (190, 190, 214), (190, 190, 214), .2)
im = Image.new("RGB", (560, 96), (246, 246, 242)); d = ImageDraw.Draw(im); d.rectangle((0, 0, 270, 96), fill=(98, 170, 58)); [d.ellipse((x, 40, x + 34, 74), outline=(248, 250, 246), width=5) for x in (18, 62)]; d.line((35, 57, 50, 30, 78, 57), fill=(248, 250, 246), width=5); d.text((112, 44), "EZBIKE", font=F("ArchivoBlack", 36), fill=(248, 250, 246), anchor="lm"); d.text((114, 76), "SALES & RENTALS", font=F("Montserrat", 15), fill=(248, 250, 246), anchor="lm"); fit(d, 418, 48, "URBANE CYCLIST", "Oswald", 40, (60, 56, 50), 260, "mm"); put("bikes", im)
def board(name, w, h, bg, t, font, ink, sub=None, edge=None): im = Image.new("RGB", (w, h), bg); d = ImageDraw.Draw(im); edge and d.rectangle((3, 3, w - 4, h - 4), outline=edge, width=4); fit(d, w / 2, h * (.4 if sub else .5), t, font, int(h * .62), ink, w - 30, "mm"); sub and fit(d, w / 2, h * .8, sub, "Montserrat", int(h * .2), ink, w - 30, "mm"); put(name, im)
board("hair", 400, 90, (232, 232, 230), "HAIR FASHION", "Oswald", (150, 40, 70)); board("oldk", 380, 90, (20, 22, 24), "Old.k", "Poppins", (238, 238, 236)); board("grass", 380, 90, (28, 50, 120), "Grasshopper", "Lobster", (238, 240, 246)); board("taste", 380, 90, (74, 30, 24), "TASTE BENDER", "Anton", (240, 196, 84)); board("walkin", 380, 100, (190, 36, 36), "WALK-IN CLINIC", "Anton", (246, 244, 240), "FAMILY DOCTOR   PHARMACY   X-RAY"); board("tnt", 460, 130, (26, 122, 72), "T&T Supermarket", "Lobster", (244, 248, 244)); board("pizza", 380, 90, (238, 234, 224), "FRESCA PIZZA & PASTA", "Oswald", (176, 34, 32), "302 College St"); board("tpl", 230, 200, (30, 84, 190), "library", "Poppins", (244, 246, 250), "Lillian H. Smith Branch")
for name, im in sorted(LATER, key=lambda q: -q[1].height): place(name, im.resize((round(im.width * .77), round(im.height * .77)), Image.LANCZOS))
A.save(OUT / "atlas.png"); json.dump({k: [round(q, 6) for q in v] for k, v in UV.items()}, open(OUT / "atlas.json", "w")); print(len(UV), "pieces, used to", pen[1] + pen[2])
