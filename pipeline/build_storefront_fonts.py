"""Subset the sign fonts (Google Fonts, SIL OFL) to the glyphs the city needs -> public/data/storefronts/fonts/*.woff2.  argv[1] = folder with the original .ttf files"""
import sys, json, gzip, struct, re, collections
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from common import DATA, ROOT
src = Path(sys.argv[1]); out = DATA / "storefronts/fonts"; out.mkdir(parents=True, exist_ok=True); C = collections.Counter()
for f in (DATA / "storefronts").glob("*_*.bin"):
    b = gzip.decompress(f.read_bytes()); n = struct.unpack("<I", b[:4])[0]; M = json.loads(b[4:4 + n])["meta"]; C.update("".join(M["names"]) + "".join(q[3] or "" for q in M.get("signs", []) if q and len(q) > 3))
voc = set((ROOT / "src/modules/storefronts/types.js").read_text()); allc = {ord(c) for c in set(C) | voc if ord(c) > 0x2ff}
latin = set(range(0x20, 0x7f)) | set(range(0xa0, 0x180)) | {0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2026}
greek = set(range(0x386, 0x3cf)); han = {c for c in allc if 0x2e80 <= c < 0xa000 or 0x3000 <= c < 0x3100 or 0xff00 <= c < 0xfff0}; hang = {c for c in allc if 0xac00 <= c < 0xd7b0}; deva = set(range(0x900, 0x980)); cyr = {c for c in allc if 0x400 <= c < 0x530}
W = {"Oswald": 600, "Montserrat": 700, "PlayfairDisplay": 700, "Cinzel": 700, "Overpass": 700, "Fredoka": 600, "DancingScript": 700, "JosefinSans": 600, "CormorantGaramond": 600, "NotoSansTC": 700, "NotoSansSC": 700, "NotoSansKR": 700, "NotoSerifTC": 700, "NotoSansDeva": 700, "NotoSans": 700}
SKIP = {"BlackHanSans", "Tilt"}; tot = 0; have = set()
for p in sorted(src.glob("*.ttf"), key=lambda p: p.stem != "NotoSansTC"):
    k = p.stem
    if k in SKIP: continue
    u = han | latin if k in ("NotoSansTC", "NotoSerifTC") else han - have if k == "NotoSansSC" else {c for c in han if c in map(ord, "".join(re.findall("[\u2e80-\u9fff]+", "".join(voc))))} if k == "MaShanZheng" else hang if k == "NotoSansKR" else deva | {32} if k == "NotoSansDeva" else latin | greek | cyr if k == "NotoSans" else {c for c in latin if c < 0x100}
    o = subset.Options(); o.flavor = None; o.layout_features = ["*"] if k == "NotoSansDeva" else ["kern", "liga", "calt", "locl"]; o.notdef_outline = False; o.name_IDs = [0, 1, 2, 13, 14]
    f = TTFont(p, lazy=True); s = subset.Subsetter(o); s.populate(unicodes=u | {32}); s.subset(f)
    if "fvar" in f: f = instancer.instantiateVariableFont(f, {a.axisTag: (W.get(k, 600) if a.axisTag == "wght" else a.defaultValue) for a in f["fvar"].axes})
    if k == "NotoSansTC": have = set(f.getBestCmap())
    f.flavor = "woff2"; f.save(out / f"{k}.woff2"); tot += (out / f"{k}.woff2").stat().st_size
print(len(list(out.glob("*.woff2"))), "fonts", tot, "bytes; han", len(han), "hangul", len(hang))
json.dump([dict(what="Shop names, categories, addresses, footprints, roads", source="Overture Maps Foundation 2026-12", url="https://overturemaps.org", licence="CDLA-Permissive-2.0 / ODbL / Apache-2.0", author="Overture Maps contributors, OpenStreetMap contributors, Meta, Microsoft, Foursquare"),
  dict(what="Billboard positions and sizes (Third Party Sign Inventory)", source="City of Toronto Open Data", url="https://open.toronto.ca/dataset/signs-third-party-sign-inventory/", licence="Open Government Licence - Toronto", author="City of Toronto"),
  dict(what="Patio positions (CafeTO)", source="City of Toronto Open Data", url="https://open.toronto.ca/dataset/cafeto-curb-lane-parklet-cafe-locations/", licence="Open Government Licence - Toronto", author="City of Toronto"),
  dict(what="Sign fonts: " + ", ".join(sorted(p.stem for p in out.glob("*.woff2"))), source="Google Fonts", url="https://github.com/google/fonts", licence="SIL Open Font Licence 1.1", author="see each font's name table")], open(ROOT / "docs/credits/storefronts.json", "w"), indent=1)
