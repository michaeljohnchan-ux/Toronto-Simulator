"""Lettering, posters, curtains and blinds of the Blender-built Spadina row (401-409). All drawn here; fonts are SIL OFL 1.1.
   python spadina_atlas.py <font dir> <out dir>   -> atlas.png, atlas.json {name: [u0, v0(top), u1, v1(bottom)]}"""
import json, random, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
FD, OUT = Path(sys.argv[1]), Path(sys.argv[2]); S, SH = 2048, 2048; A = Image.new("RGBA", (S, SH), (24, 24, 26, 255)); UV = {}; pen = [4, 4, 0]; random.seed(405)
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
A.save(OUT / "atlas.png"); json.dump({k: [round(q, 6) for q in v] for k, v in UV.items()}, open(OUT / "atlas.json", "w")); print(len(UV), "pieces, used to", pen[1] + pen[2])
