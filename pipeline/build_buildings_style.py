"""Facade style, colours, storeys and flags from class, height, footprint, frontage, addresses, places, neighbourhood and era."""
import re
import numpy as np

VICT = {"Cabbagetown-South St.James Town", "Trinity-Bellwoods", "Kensington Market", "Kensington-Chinatown", "Annex", "Palmerston-Little Italy", "Little Portugal", "West Queen West", "South Parkdale", "Parkdale", "Moss Park", "Regent Park",
        "Church-Wellesley", "University", "Huron Sussex", "Brockton Village", "South Riverdale", "North Riverdale", "Bay-Cloverhill", "Distillery District", "Wellington Place", "Downtown Yonge East", "East Chinatown", "North St.James Town", "Dufferin Grove",
        "Yonge-Bay Corridor", "Fort York-Liberty Village", "St Lawrence-East Bayfront-The Islands", "Harbourfront-CityPlace", "Financial District", "Exhibition Place", "Liberty Village"}
EDW = {"Dovercourt Village", "Davenport", "Corso Italia-Davenport", "Roncesvalles", "High Park-Swansea", "High Park North", "Runnymede-Bloor West Village", "Junction Area", "Junction Triangle", "Wallace Emerson", "Greenwood-Coxwell", "Blake-Jones", "The Pocket", "Playter Estates-Danforth",
       "Danforth", "East End-Danforth", "The Beaches", "Woodbine Corridor", "Upper Beaches", "Weston-Pelham Park", "Oakwood Village", "Humewood-Cedarvale", "Wychwood", "Wychwood Park", "Yonge-St.Clair", "Rosedale-Moore Park", "Lawrence Park South", "Lawrence Park North", "North Toronto",
       "Mount Pleasant East", "South Eglinton-Davisville", "Yonge-Eglinton", "Forest Hill South", "Forest Hill North", "Caledonia-Fairbank", "Old East York", "Broadview North", "Leaside-Bennington", "Lambton Baby Point", "Kingsway South", "Casa Loma", "Mimico-Queensway", "Weston", "Mount Dennis",
       "New Toronto", "Bedford Park-Nortown", "Woodbine-Lumsden", "Danforth East York", "Keelesdale-Eglinton West", "Rockcliffe-Smythe", "Beechborough-Greenbrook", "Birchcliffe-Cliffside", "Oakridge", "Long Branch"}
CONDO = {"Harbourfront-CityPlace", "Liberty Village", "Fort York-Liberty Village", "Humber Bay Shores", "Yonge-Doris", "Yonge-Bay Corridor", "Church-Wellesley", "Downtown Yonge East", "Bay-Cloverhill", "Wellington Place", "St Lawrence-East Bayfront-The Islands", "Yonge-Eglinton", "Regent Park", "Moss Park",
         "Henry Farm", "Bayview Village", "Financial District", "Willowdale", "Willowdale West", "East Willowdale", "Lansing-Westgate", "Avondale", "Etobicoke City Centre", "Islington", "Exhibition Place", "West Queen West", "Kensington-Chinatown", "Distillery District", "South Riverdale", "Scarborough Centre", "University"}
LOFT = {"Wellington Place", "Fort York-Liberty Village", "Liberty Village", "Distillery District", "West Queen West", "Junction Triangle", "South Riverdale", "Moss Park", "St Lawrence-East Bayfront-The Islands", "Kensington-Chinatown", "Wallace Emerson", "Trinity-Bellwoods", "South Parkdale", "Junction Area", "Greenwood-Coxwell", "Downtown Yonge East"}
WEALTHY = {"Rosedale-Moore Park", "Forest Hill South", "Forest Hill North", "Bridle Path-Sunnybrook-York Mills", "Lawrence Park South", "Lawrence Park North", "Kingsway South", "Lambton Baby Point", "Casa Loma", "St.Andrew-Windfields", "Princess-Rosethorn", "Yonge-St.Clair", "Leaside-Bennington", "Bedford Park-Nortown", "Edenbridge-Humber Valley"}

RED = [(134, 66, 50), (146, 76, 58), (122, 60, 47), (156, 86, 66), (112, 58, 48), (140, 72, 60), (128, 74, 58)]
BUFF = [(190, 165, 122), (178, 152, 112), (200, 178, 138), (168, 143, 106)]
BROWN = [(108, 78, 62), (122, 90, 70), (96, 70, 58), (134, 104, 84)]
TAN = [(182, 150, 118), (170, 138, 108), (194, 168, 138), (160, 130, 104), (178, 158, 134)]
PAINT = [(226, 222, 212), (206, 204, 198), (92, 96, 102), (60, 62, 66), (150, 160, 158), (214, 204, 180), (120, 132, 140), (168, 82, 70), (218, 190, 130), (110, 128, 116)]
CONC = [(172, 168, 160), (184, 180, 172), (160, 156, 148), (196, 192, 184), (178, 170, 158)]
STONE = [(186, 176, 156), (172, 164, 148), (198, 190, 172), (160, 152, 138)]
GLASSF = [(148, 158, 164), (170, 176, 180), (120, 130, 138), (190, 194, 196), (98, 106, 112)]
SHINGLE = [(74, 72, 70), (92, 88, 84), (60, 58, 57), (104, 96, 88), (88, 74, 64), (70, 62, 56), (112, 108, 104), (82, 84, 88), (66, 68, 72), (98, 84, 74)]
FLATROOF = [(142, 138, 130), (120, 117, 111), (166, 163, 156), (98, 96, 93), (184, 183, 179), (150, 143, 131), (206, 206, 203), (84, 83, 82)]
NAMED = {"#FF0000": (150, 72, 56), "#8B4513": (122, 84, 62), "#FFFFFF": (222, 219, 212), "#000000": (48, 48, 50), "#778899": (142, 144, 146), "#FFA500": (178, 116, 78), "#0000FF": (92, 112, 138), "#008000": (92, 112, 94), "#FFFF00": (204, 182, 132), "#EEDFCC": (212, 198, 174),
         "#FBD7B3": (206, 178, 146), "#008080": (92, 132, 124), "#C0C0C0": (178, 180, 182), "#B03060": (134, 62, 54), "#FFC0CB": (206, 166, 156), "#FFD700": (206, 178, 116)}
# well known towers: (regex, style, wall)
FAMOUS = [(r"^First Canadian Place", 1, (206, 208, 208)), (r"^Scotia Plaza|^Bank of Nova Scotia", 3, (138, 84, 72)), (r"Toronto.Dominion (Bank )?Tower|^TD (North|South|West|East) Tower|^TD Bank|^TD Centre|^Maritime Life Tower|^Canadian Pacific Tower|^Ernst|^222 Bay|^95 Wellington", 2, (38, 36, 34)), (r"^Commerce Court West", 1, (164, 170, 174)), (r"^Commerce Court", 3, (176, 164, 142)),
          (r"^Royal Bank Plaza", 1, (190, 152, 84)), (r"^Sun Life", 1, (146, 152, 156)), (r"TD Canada Trust|^Brookfield Place|^Bay.Wellington", 1, (150, 166, 168)), (r"^RBC Centre|^Simcoe Place|^Citigroup|^Dundee|^Telus", 1, (160, 172, 178)), (r"^Exchange Tower", 1, (150, 156, 158)), (r"^Aura|^College Park", 4, (140, 156, 166)), (r"^Fairmont Royal York", 3, (186, 174, 148)), (r"^Bay Adelaide", 1, (158, 172, 180)), (r"^EY Tower", 1, (156, 170, 178)), (r"^Four Seasons", 4, (150, 166, 176)),
          (r"^Simpson Tower", 3, (170, 166, 158)), (r"CIBC S(Q|q)", 1, (176, 190, 198)), (r"^The St\.? Regis|^Trump", 1, (150, 162, 170)), (r"^Royal Trust", 2, (38, 36, 34)), (r"^Manulife (Centre|Center)", 3, (150, 140, 126)), (r"^Hudson's Bay Centre", 3, (156, 148, 136)), (r"^Sheraton", 3, (168, 160, 146)), (r"^Robarts", 3, (170, 162, 148)),
          (r"^Canada Life", 3, (190, 180, 160)), (r"^Whitney Block|^Ontario Legis|^Queen's Park", 18, (150, 94, 78)), (r"^L Tower", 4, (156, 170, 178))]
FAMOUS = [(re.compile(p, re.I), s, c) for p, s, c in FAMOUS]


class Rng:
    """deterministic per-building stream."""
    def __init__(s, seed): s.x = (seed * 2654435761 + 12345) & 0xFFFFFFFF
    def __call__(s): s.x = (s.x * 1664525 + 1013904223) & 0xFFFFFFFF; return ((s.x ^ (s.x >> 13)) & 0xFFFFFF) / 0x1000000
    def pick(s, l): return l[int(s() * len(l)) % len(l)]


def tag_colour(c):
    if not c: return None
    c = c.upper()
    if c in NAMED: return NAMED[c]
    if not re.match(r"^#[0-9A-F]{6}$", c): return None
    v = np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], float); g = v.mean(); return tuple(int(x) for x in np.clip(g + (v - g) * 0.7, 28, 232))


def jitter(c, r, a=9):
    k = (r() - 0.5) * 2 * a; return tuple(int(min(240, max(20, x + k + (r() - 0.5) * a * 0.7))) for x in c)


def classify(b, A, L, W, H, top_flat, r, party, year):
    """-> style. A footprint area, L/W long/short side, H main roof height above ground, party = touching neighbours."""
    cls, sub, hood, lu, name = b["cls"], b["subtype"], b["hood"] or "", b["lu"], b["name"] or ""; road = b["road"]; old = hood in VICT; edw = hood in EDW; civ = b["civ"] or {}
    setback = b["fdist"] - (road[2] / 2 if road else 8); main = road and road[0] in ("primary", "secondary", "tertiary", "trunk"); res = cls in ("detached", "house", "semidetached_house", "terrace", "residential") or (cls is None and lu == 1)
    fl = b["floors"] or 0; units = b["units"]
    for p, s, _ in FAMOUS:
        if name and p.search(name) and (H > 40 or s in (3, 18)): return s
    if cls in ("roof", "carport"): return 22
    if cls == "construction": return 21
    if cls in ("parking",) or (civ.get("parking") and A > 900 and H < 30 and sub is None and not b["ret"]) or re.search(r"parking garage|parkade", name, re.I): return 20
    if cls in ("garage", "garages", "shed", "outbuilding", "static_caravan", "greenhouse", "barn", "toilets", "service", "shelter") and A < 160: return 17
    if cls in ("church", "cathedral", "chapel") or (sub == "religious" and cls not in ("mosque", "synagogue", "temple")): return 16 if A > 120 else 8
    if cls in ("mosque", "synagogue", "temple"): return 15
    if hood == "University" or cls in ("university", "college"):
        if H < 30 and (cls in ("university", "college", "dormitory") or sub == "education"): return 18 if hood == "University" and (year and year < 1945 or r() < 0.42) else (3 if r() < 0.5 else 15)
    if cls in ("school", "kindergarten") or sub == "education" or lu == 5 and A > 500: return 15
    if cls == "hospital" or sub == "medical": return 3 if H > 18 else 15
    if cls in ("industrial", "warehouse", "hangar") or sub == "industrial":
        if (old or hood in LOFT) and 8 < H < 32 and A > 300 and (year or hood in LOFT): return 12
        return 14
    if H > 28:                                                        # towers
        office = cls in ("office", "commercial") or sub == "commercial" and cls != "hotel" or civ.get("office", 0) >= 2 and units < 60
        condo = civ.get("condo") or re.search(r"condo|residence|lofts|living", name, re.I) or (units > 70 and hood in CONDO)
        if cls == "apartments" or (res and not office): office = False
        if hood in ("Financial District",) and not condo and cls != "apartments" and units < 90: office = True
        if hood in ("Yonge-Bay Corridor", "University") and not condo and cls != "apartments" and units < 40 and H < 120: office = True
        if office:
            if year and year < 1945: return 3
            q = r(); return (1 if q < 0.62 else 2 if q < 0.78 else 3) if H > 60 else (1 if q < 0.42 else 2 if q < 0.52 else 3)
        if cls == "hotel" or civ.get("hotel"): return 3 if r() < 0.6 else 1
        if hood in CONDO: return 4 if (units > 40 or H > 70 or r() < 0.65) and not (fl and 0) else 5
        return 4 if H > 105 or (units > 150 and r() < 0.45) or condo else 5
    if cls == "apartments" or (sub == "residential" and H > 13 and A > 350): return (4 if hood in CONDO and H > 20 and r() < 0.5 else 5 if H > 20 and not old else 6)
    if A < 48 and not b["naddr"] or (b["lane"] < 6 and A < 75 and H < 5.5 and not b["naddr"] and not main): return 17
    shop = b["ret"] > 0 or cls in ("retail", "supermarket", "kiosk") or lu == 2
    if hood in LOFT and A > 420 and 8.5 < H < 30 and top_flat and not res and (year or r() < 0.6): return 12
    if (main or b["ret"] >= 2) and setback < 6.5 and H < 17 and A < 900 and (shop or (party and (old or edw) and cls not in ("detached", "house", "semidetached_house", "terrace") and top_flat)): return 11
    if cls in ("retail", "supermarket") or (shop and not res and A > 260): return 13 if A > 700 or setback > 12 else 11
    if cls == "office" or sub == "commercial" or cls == "commercial": return 13 if H < 5.5 and A > 600 else 3 if A > 500 else 6
    if sub in ("civic", "transportation", "entertainment"): return 15 if A > 200 else 0
    if A > 480 and not res:
        if lu == 3: return 14
        if lu in (2, 4): return 13 if H < 8 else 3
        if H > 9: return 6
        return 15 if lu in (5, 6, 7) else 13 if main else 6
    # ----- houses
    one = H < 4.3
    if cls == "terrace" or (party >= 2 and res): return 7 if old else 8 if edw else 19
    if year: return 7 if year < 1903 else 8 if year < 1946 else 10
    if top_flat and H > 6.5 and A > 85 and party == 0 and (old or edw) and r() < 0.55: return 19         # modern infill
    if old: return 7 if not (one and party == 0 and r() < 0.25) else 9
    if edw: return 9 if one and party == 0 else 8
    if cls == "semidetached_house" or party: return 10 if not one else 9
    return 9 if one or H < 4.9 and r() < 0.6 else 10


def dress(b, s, A, H, r, g, party, year, vols_h):
    """wall / roof colours, flags. g = shared stream for a touching row so neighbours match."""
    hood = b["hood"] or ""; old, edw = hood in VICT, hood in EDW; name = b["name"] or ""; wall = tag_colour(b["fcol"]); fm = b["fmat"]; q = g()
    if wall is None and name:
        for p, _, c in FAMOUS:
            if p.search(name): wall = c; break
    if wall is None:
        if fm == "brick" and s not in (7, 8, 9, 10, 11, 12): wall = g.pick(RED + BROWN + TAN)
        elif fm == "stone": wall = g.pick(STONE)
        elif fm in ("concrete", "cement_block"): wall = g.pick(CONC)
        elif fm == "wood": wall = g.pick(BROWN + PAINT)
        elif fm in ("plaster",): wall = g.pick(PAINT[:2] + TAN + [(214, 204, 180)])
        elif s in (1,): wall = r.pick(GLASSF)
        elif s == 2: wall = r.pick([(40, 38, 36), (52, 48, 44), (64, 58, 50), (46, 48, 52)])
        elif s == 3: wall = r.pick(CONC + STONE + [(150, 128, 112), (120, 104, 92)])
        elif s == 4: wall = r.pick(GLASSF + [(204, 206, 206), (72, 76, 80), (160, 166, 170)])
        elif s == 5: wall = r.pick(BUFF[:2] + TAN + BROWN[:2] + CONC + [(152, 100, 78), (206, 198, 184), (166, 118, 92)])
        elif s == 6: wall = r.pick(RED + BROWN + TAN) if old or edw or q < .5 else r.pick(TAN + BROWN + CONC)
        elif s == 7: wall = g.pick(RED) if q < 0.7 else g.pick(BUFF) if q < 0.86 else g.pick(PAINT)
        elif s == 8: wall = (g.pick(STONE + RED + BROWN) if hood in WEALTHY else g.pick(RED + BROWN[:2])) if q < 0.84 else g.pick(BUFF) if q < 0.92 else g.pick(PAINT)
        elif s == 9: wall = g.pick(RED[:4] + [(150, 88, 70), (164, 104, 82)]) if q < 0.45 else g.pick(TAN + BUFF) if q < 0.78 else g.pick(BROWN) if q < 0.9 else g.pick(PAINT[:2] + STONE)
        elif s == 10: wall = g.pick(STONE + TAN) if hood in WEALTHY and q < .6 else g.pick(RED + [(158, 98, 76), (150, 88, 70)]) if q < 0.45 else g.pick(TAN + BUFF) if q < 0.8 else g.pick(BROWN + PAINT[:2])
        elif s == 11: wall = r.pick(RED) if q < 0.46 else r.pick(BUFF) if q < 0.62 else r.pick(BROWN) if q < 0.74 else r.pick(PAINT)
        elif s == 12: wall = r.pick(RED + BROWN[:2] + BUFF[1:2])
        elif s == 13: wall = r.pick(CONC + TAN + [(206, 202, 194), (140, 90, 72)])
        elif s == 14: wall = r.pick(CONC + [(196, 198, 198), (150, 160, 168), (170, 150, 124), (128, 84, 66), (210, 206, 196)])
        elif s == 15: wall = r.pick(RED[:3] + TAN + BROWN + BUFF)
        elif s == 16: wall = r.pick(RED[:3] + BUFF + STONE)
        elif s == 17: wall = r.pick(PAINT + BROWN + RED[:2] + [(206, 204, 198)])
        elif s == 18: wall = r.pick(STONE + [(150, 142, 128)])
        elif s == 19: wall = g.pick(RED + BROWN + PAINT[:4] + CONC[:2])
        else: wall = r.pick(CONC + TAN)
        wall = jitter(wall, r, 7 if party else 10)
    roof = tag_colour(b["rcol"]); return wall, roof


def roof_colour(b, s, pitched, r, g):
    if not pitched: return jitter(r.pick(FLATROOF if s not in (13, 14) else FLATROOF[2:] + [(214, 214, 210)]), r, 8)
    if s in (16, 18): return jitter(r.pick([(74, 76, 80), (88, 84, 82), (98, 134, 118), (70, 66, 64)]), r, 5)
    if s in (13, 14): return jitter(r.pick([(128, 132, 136), (150, 152, 152), (96, 104, 110), (118, 74, 60)]), r, 8)
    return jitter(g.pick(SHINGLE), r, 6)


STOREY = {1: 3.95, 2: 3.8, 3: 3.8, 4: 2.95, 5: 2.75, 6: 3.0, 7: 3.15, 8: 2.95, 9: 2.8, 10: 2.9, 11: 3.5, 12: 4.0, 13: 5.0, 14: 6.0, 15: 3.8, 16: 9.0, 17: 3.0, 18: 3.8, 19: 3.0, 20: 3.0, 21: 3.1, 22: 5.0, 0: 3.1}
