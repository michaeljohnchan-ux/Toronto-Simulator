"""Overture places + addresses + footprints + roads -> public/data/storefronts/*
  <tx>_<tz>.bin  shopfront slots, street-name posts, regulatory signs, laneway graffiti panels of one tile
  index.bin      compact city-wide search index (places + streets) for ctx.services.places
Run: cd pipeline && python3 build_storefronts.py [x0 z0 x1 z1]"""
import collections, gc, json, os, math, re, sys, time, unicodedata
from pathlib import Path
import numpy as np, shapely
from shapely import STRtree
from common import *

OUT = DATA / "storefronts"
# ---------------------------------------------------------------- shop types (same order as src/modules/storefronts/types.js)
TYPES = ["gift", "restaurant", "cafe", "bar", "fastfood", "bakery", "convenience", "grocery", "clothing", "jewellery", "hair", "nails", "pharmacy", "bank", "clinic", "office",
         "electronics", "books", "home", "laundry", "cannabis", "liquor", "gym", "gallery", "pets", "flowers", "auto", "hotel", "bigbox", "vacant", "lobby", "cinema", "community", "optical", "music", "toys"]
TI = {k: i for i, k in enumerate(TYPES)}
WIDE = {"bigbox": 22, "grocery": 10, "bank": 11, "pharmacy": 10, "cinema": 13, "hotel": 12, "gym": 9, "home": 8, "clothing": 7, "electronics": 7, "auto": 10, "liquor": 9, "lobby": 5}
BASIC = {  # basic_category -> (type, weight)
 "restaurant": ("restaurant", 1), "casual_eatery": ("restaurant", 1), "fast_food_restaurant": ("fastfood", 1), "coffee_shop": ("cafe", 1.05), "cafe": ("cafe", 1), "bar": ("bar", 1), "lounge": ("bar", .8), "dance_club": ("bar", .8), "nightlife_venue": ("bar", .8),
 "non_alcoholic_beverage_venue": ("cafe", 1), "smoothie_juice_bar": ("cafe", .9), "fashion_and_apparel_store": ("clothing", 1), "hardware_home_and_garden_store": ("home", .8), "personal_or_beauty_service": ("hair", .9), "food_and_beverage_store": ("grocery", 1),
 "convenience_store": ("convenience", 1.05), "electronics_store": ("electronics", .9), "flowers_and_gifts_store": ("gift", .9), "pharmacy_and_drug_store": ("pharmacy", 1.05), "bank_or_credit_union": ("bank", 1.05), "shopping": ("gift", .6), "specialty_store": ("gift", .8),
 "laundry_service": ("laundry", 1), "sporting_goods_store": ("clothing", .9), "arts_crafts_and_hobby_store": ("gift", .85), "personal_care_and_beauty_store": ("hair", .9), "books_music_and_video_store": ("books", 1), "gym": ("gym", .8), "sport_or_fitness_facility": ("gym", .6), "fitness_studio": ("gym", .75),
 "sport_or_recreation_club": ("gym", .55), "dental_clinic": ("clinic", .6), "vision_or_eye_care_clinic": ("optical", .85), "wellness_service": ("nails", .75), "complementary_and_alternative_medicine": ("clinic", .45), "physical_medicine_and_rehabilitation": ("clinic", .45), "diagnostics_imaging_or_lab_service": ("clinic", .35),
 "outpatient_care_facility": ("clinic", .4), "primary_care_or_general_clinic": ("clinic", .5), "walk_in_clinic": ("clinic", .7), "medical_service": ("clinic", .35), "health_care": ("clinic", .35), "attorney_or_law_firm": ("office", .22), "financial_service": ("office", .35), "travel_service": ("office", .5), "professional_service": ("office", .2),
 "real_estate_service": ("office", .15), "printing_service": ("office", .6), "shipping_or_delivery_service": ("office", .6), "technical_service": ("electronics", .4), "telecommunications_service": ("electronics", .6), "office_supply_store": ("office", .8), "tutoring_service": ("office", .4), "specialty_school": ("office", .35), "family_service": ("community", .4),
 "art_gallery": ("gallery", .8), "second_hand_store": ("gift", .95), "animal_or_pet_service": ("pets", .8), "animal_and_pet_store": ("pets", 1), "music_venue": ("bar", .7), "musical_instrument_and_pro_audio_store": ("music", 1), "toys_and_games_store": ("toys", 1), "automotive_service": ("auto", .6), "vehicle_parts_store": ("auto", .7), "auto_dealer": ("auto", .5), "rental_service": ("office", .4),
 "hotel": ("hotel", .8), "discount_store": ("bigbox", 1), "department_store": ("bigbox", 1), "warehouse_club_store": ("bigbox", 1), "superstore": ("bigbox", 1), "movie_theater": ("cinema", 1), "theatre_venue": ("cinema", .9), "comedy_club": ("bar", .8), "social_or_community_service": ("community", .3), "community_center": ("community", .3), "civic_organization": ("community", .2),
 "christian_place_of_worship": ("community", .15), "psychic_advising": ("nails", .5), "food_court": ("fastfood", .3), "arcade": ("toys", .7), "gaming_venue": ("toys", .6), "brewery": ("bar", .9), "event_or_party_service": ("office", .3), "media_service": ("office", .3), "design_service": ("office", .25), "legal_service": ("office", .3), "government_office": ("community", .3), "library": ("community", .5),
 "farmers_market": ("grocery", .5), "market": ("grocery", .6), "embassy": ("office", .15), "adult_entertainment_venue": ("bar", .5), "distillery": ("bar", .9), "winery": ("liquor", .7)}
TAX = {  # taxonomy.primary overrides
 "pizza_restaurant": ("fastfood", 1), "burger_restaurant": ("fastfood", 1), "chicken_restaurant": ("fastfood", 1), "sandwich_shop": ("fastfood", 1), "bakery": ("bakery", 1.05), "dessert_shop": ("bakery", 1), "ice_cream_shop": ("bakery", 1), "donut_shop": ("cafe", 1), "candy_store": ("bakery", .95), "chocolatier": ("bakery", 1), "bagel_shop": ("bakery", 1), "gelato_shop": ("bakery", 1),
 "frozen_yogurt_shop": ("bakery", 1), "cupcake_shop": ("bakery", 1), "pie_shop": ("bakery", 1), "gastropub": ("bar", 1), "tapas_bar": ("bar", 1), "bar_and_grill_restaurant": ("bar", 1), "nail_salon": ("nails", 1), "tanning_salon": ("nails", .7), "laser_hair_removal": ("nails", .7), "skin_care_and_makeup": ("nails", .8), "tattoo_and_piercing": ("gallery", .9), "tattoo": ("gallery", .9), "shoe_repair": ("laundry", 1), "tailor": ("laundry", .95),
 "life_coach": None, "makeup_artist": None, "hair_stylist": ("hair", .5), "jewelry_store": ("jewellery", 1), "watch_store": ("jewellery", 1), "eyewear_store": ("optical", 1), "sunglasses_store": ("optical", 1), "liquor_store": ("liquor", 1.05), "beer_wine_spirits_store": ("liquor", 1.05), "tobacco_shop": ("cannabis", .9), "cannabis_dispensary": ("cannabis", 1.05), "smoke_and_vape_store": ("cannabis", 1),
 "vitamin_and_supplement_store": ("pharmacy", .8), "health_food_store": ("grocery", .9), "florist": ("flowers", 1), "building_supply_store": ("home", .5), "hardware_store": ("home", 1), "furniture_store": ("home", 1), "contractor": None, "real_estate_agent": None, "accountant": ("office", .25), "check_cashing_payday_loans": ("office", 1), "money_transfer_service": ("office", .8), "currency_exchange": ("office", .8),
 "financial_service": ("office", .3), "insurance_agency": ("office", .4), "mortgage_broker": None, "investing": None, "trusts": None, "web_designer": None, "software_development": None, "life_insurance": None, "photography_service": None, "event_photography_service": None, "dj_service": None, "party_and_event_planning": None, "wedding_planning": None, "caterer": ("restaurant", .4),
 "key_and_locksmith": ("home", .5), "bike_store": ("home", 1), "bike_repair_maintenance": ("home", .9), "mobile_phone_repair": ("electronics", 1), "mobile_phone_store": ("electronics", 1), "it_service_and_computer_repair": ("electronics", .5), "laboratory": None, "machine_shop": None, "day_care_preschool": ("community", .5), "home_health_care": None, "karaoke_venue": ("bar", 1), "grocery_store": ("grocery", 1), "music_and_dvd_store": ("music", 1), "vinyl_record_store": ("music", 1),
 "video_game_store": ("toys", 1), "comic_books_store": ("books", 1), "post_office": ("office", .5), "car_rental_service": ("auto", .5), "truck_rental_service": None, "limo_service": None, "dog_walker": None, "pet_sitting": None, "medical_supply_store": ("pharmacy", .7), "hearing_aid_store": ("optical", .8), "auction_house": ("gallery", .7), "party_supply_store": ("gift", 1), "driving_school": ("office", .5), "pawn_shop": ("electronics", 1),
 "cooking_school": ("restaurant", .4), "dance_studio": ("gym", .6), "fitness_trainer": None, "counseling": None, "psychology": None, "nanny_service": None, "advertising_agency": None, "business_consulting": None, "employment_agency": ("office", .3), "towing_service": None, "auto_detailing": ("auto", .5), "internet_marketing_service": None, "marketing_agency": None, "coworking_space": ("lobby", .4), "doctors_office": ("clinic", .3), "home_developer": None, "property_management": None, "gas_station": None,
 "food_delivery_service": None, "pop_up_store": ("clothing", .5), "nursery_and_gardening_store": ("flowers", .8)}
BIGNAMES = re.compile(r"\b(walmart|costco|no frills|loblaws|metro|sobeys|real canadian superstore|food basics|freshco|canadian tire|home depot|best buy|winners|homesense|marshalls|value village|dollarama|longo'?s|farm boy|t&t|whole foods|staples|ikea|lowe'?s|rona|giant tiger|galleria supermarket|h mart|shoppers drug mart|rexall|lcbo|the beer store|indigo|uniqlo|h&m|zara|old navy|sport chek|decathlon|hudson'?s bay|nordstrom)\b", re.I)
PHARM = re.compile(r"\b(shoppers drug mart|rexall|pharma|guardian)\b", re.I)
UPPER = re.compile(r"\b(2nd|3rd|4th|5th|second|third|upper|floor|flr|suite|ste|lower level|basement|penthouse|ph)\b|#\s*[2-9]\d\d|unit\s*[2-9]\d\d|-\s*[2-9]\d\d\b", re.I)

# ---------------------------------------------------------------- neighbourhood shopping streets: (label, sign language, street, cross A, cross B)
HOODS = [("CHINATOWN", "zh", "Spadina Avenue", "Sullivan Street", "College Street"), ("CHINATOWN", "zh", "Dundas Street West", "Beverley Street", "Augusta Avenue"), ("CHINATOWN EAST", "zh", "Gerrard Street East", "Broadview Avenue", "Logan Avenue"), ("CHINATOWN EAST", "zh", "Broadview Avenue", "Simpson Avenue", "Dundas Street East"),
 ("KOREATOWN", "ko", "Bloor Street West", "Bathurst Street", "Christie Street"), ("WILLOWDALE", "ko", "Yonge Street", "Finch Avenue East", "Steeles Avenue East"), ("GREEKTOWN", "el", "Danforth Avenue", "Hampton Avenue", "Dewhurst Boulevard"), ("LITTLE ITALY", "it", "College Street", "Bathurst Street", "Shaw Street"),
 ("RUA AÇORES", "pt", "Dundas Street West", "Ossington Avenue", "Lansdowne Avenue"), ("LITTLE PORTUGAL", "pt", "Dundas Street West", "Shaw Street", "Ossington Avenue"), ("LITTLE PORTUGAL", "pt", "College Street", "Shaw Street", "Dufferin Street"), ("GERRARD INDIA BAZAAR", "hi", "Gerrard Street East", "Greenwood Avenue", "Coxwell Avenue"),
 ("CORSO ITALIA", "it", "St. Clair Avenue West", "Westmount Avenue", "Lansdowne Avenue"), ("LITTLE JAMAICA", "", "Eglinton Avenue West", "Marlee Avenue", "Keele Street"), ("RONCESVALLES VILLAGE", "pl", "Roncesvalles Avenue", "Queen Street West", "Dundas Street West"), ("KENSINGTON MARKET", "", "Augusta Avenue", "Queen Street West", "College Street"), ("KENSINGTON MARKET", "", "Kensington Avenue", "Dundas Street West", "St. Andrew Street"),
 ("KENSINGTON MARKET", "", "Baldwin Street", "Augusta Avenue", "Spadina Avenue"), ("BALDWIN VILLAGE", "", "Baldwin Street", "Beverley Street", "McCaul Street"), ("QUEEN STREET WEST", "", "Queen Street West", "Simcoe Street", "Bathurst Street"), ("WEST QUEEN WEST", "", "Queen Street West", "Bathurst Street", "Gladstone Avenue"), ("PARKDALE VILLAGE", "", "Queen Street West", "Dufferin Street", "Roncesvalles Avenue"),
 ("DOWNTOWN YONGE", "", "Yonge Street", "Richmond Street East", "Grosvenor Street"), ("YORKVILLE", "", "Yorkville Avenue", "Yonge Street", "Avenue Road"), ("YORKVILLE", "", "Cumberland Street", "Yonge Street", "Avenue Road"), ("BLOOR YORKVILLE", "", "Bloor Street West", "Yonge Street", "Avenue Road"), ("THE ANNEX", "", "Bloor Street West", "Spadina Avenue", "Bathurst Street"), ("CHURCH WELLESLEY VILLAGE", "", "Church Street", "Alexander Street", "Isabella Street"),
 ("ENTERTAINMENT DISTRICT", "", "King Street West", "University Avenue", "Spadina Avenue"), ("LESLIEVILLE", "", "Queen Street East", "Empire Avenue", "Leslie Street"), ("RIVERSIDE", "", "Queen Street East", "Davies Avenue", "Empire Avenue"), ("THE BEACH", "", "Queen Street East", "Woodbine Avenue", "Victoria Park Avenue"), ("BLOOR WEST VILLAGE", "", "Bloor Street West", "Glendonwynne Road", "Jane Street"),
 ("OSSINGTON", "", "Ossington Avenue", "Queen Street West", "Dundas Street West"), ("LITTLE TIBET", "", "Queen Street West", "Jameson Avenue", "Dufferin Street"), ("CABBAGETOWN", "", "Parliament Street", "Gerrard Street East", "Wellesley Street East"), ("ST LAWRENCE", "", "Front Street East", "Yonge Street", "Jarvis Street"), ("THE JUNCTION", "", "Dundas Street West", "Keele Street", "Quebec Avenue"), ("HARBORD VILLAGE", "", "Harbord Street", "Spadina Avenue", "Bathurst Street"),
 ("YONGE LAWRENCE VILLAGE", "", "Yonge Street", "Lawrence Avenue West", "Yonge Boulevard"), ("ROSEDALE MAIN STREET", "", "Yonge Street", "Davenport Road", "Woodlawn Avenue East"), ("AGINCOURT", "zh", "Sheppard Avenue East", "Kennedy Road", "McCowan Road"), ("AGINCOURT", "zh", "Midland Avenue", "Sheppard Avenue East", "Finch Avenue East")]
LANG = ["", "zh", "ko", "el", "it", "pt", "hi", "pl"]

SUF = {"street": "st", "avenue": "ave", "av": "ave", "road": "rd", "boulevard": "blvd", "drive": "dr", "square": "sq", "crescent": "cres", "court": "crt", "ct": "crt", "place": "pl", "lane": "lane", "terrace": "ter", "terr": "ter", "parkway": "pkwy", "trail": "trl", "circle": "crcl", "gardens": "gdns", "heights": "hts", "west": "w", "east": "e", "north": "n", "south": "s", "saint": "st"}
def nstreet(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower().replace(".", " ").replace("'", "").replace(",", " ")
    return " ".join(SUF.get(w, w) for w in s.split())
ADDR = re.compile(r"^\s*(?:unit\s*\S+\s*[-,]?\s*|#?\s*\d+\s*-\s*)?(\d+)\s*[a-zA-Z]?\b[\s,]*(?:1/2\s*)?([^,#]+?)(?:\s*(?:,|#|unit|suite|ste\b|floor|flr|\d+(?:st|nd|rd|th)\s+f).*)?$", re.I)
def parse_addr(s):
    m = ADDR.match(s or "")
    if not m: return None
    return int(m[1]), re.sub(r"\s+\d+.*$", "", nstreet(m[2]))
def clean(n):
    n = re.sub(r"[\U0001F000-\U0001FFFF\u2600-\u27BF\uFE0F\u200d]", "", n).strip(); o = n
    n = re.split(r"\s+[|•–—]\s+|\s+-\s+|\s*:\s+|\s+@\s+", n)[0]
    n = re.sub(r"\s*[\(\[].*?[\)\]]", "", n) or o
    n = re.sub(r",?\s*(inc|ltd|llc|corp|limited|incorporated)\.?$", "", n, flags=re.I).strip(" ,-")
    if len(n.split()) > 2: n = re.sub(r"\s+(toronto|scarborough|etobicoke|north york|mississauga)(,?\s*on)?$", "", n, flags=re.I)
    if len(n) > 34:
        w = n.split(); n = ""
        for t in w:
            if len(n) + len(t) > 32: break
            n = (n + " " + t).strip()
        n = re.sub(r"\s+(and|&|of|the|at|in|for|by|de)$", "", n, flags=re.I) or o[:32]
    return n
def key_name(n): return re.sub(r"[^a-z0-9\u0370-\uffff]", "", n.lower())[:9]
def hash2(x, y):
    h = ((x & 0xffffffff) * 374761393 ^ (y & 0xffffffff) * 668265263) & 0xffffffff; h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff; return h ^ (h >> 16)
cumlen = lambda c: np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]

# ================================================================ roads
def load_roads():
    ok = {"primary", "secondary", "tertiary", "residential", "unclassified", "living_street", "pedestrian", "trunk"}; keep = ("cls", "sub", "name", "oneway", "width", "xz", "speed", "conn")
    N, alleys, cyc, tram = [], [], [], []
    for r in roads():
        if r["subtype"] == "rail":
            if r["cls"] == "tram": tram.append(shapely.LineString(r["xz"]))
        elif r["cls"] == "cycleway": cyc.append(shapely.LineString(r["xz"]))
        elif r["sub"] == "alley" and not r["bridge"].any(): alleys.append((r["name"] or "", r["xz"]))
        elif r["name"] and r["cls"] in ok and r["sub"] != "link" and not r["tunnel"].all(): N.append({k: r[k] for k in keep})
    gc.collect(); return N, alleys, cyc, tram
def intersections(N):
    """clusters of connectors shared by differently named roads -> [{p, names, spread, arms:{name:[(dir, width, road, sgn)]}}]"""
    C = collections.defaultdict(list)
    for r in N:
        for c, at in r["conn"]: C[c].append((r, at))
    pts = []
    for c, L in C.items():
        if len({r["name"] for r, _ in L}) < 2: continue
        r, at = L[0]; s = cumlen(r["xz"]); q = at * s[-1]; p = np.array([np.interp(q, s, r["xz"][:, 0]), np.interp(q, s, r["xz"][:, 1])]); arms = {}
        for r, at in L:
            s = cumlen(r["xz"]); q = at * s[-1]
            for d in (18, -18):
                e = np.clip(q + d, 0, s[-1]); v = np.array([np.interp(e, s, r["xz"][:, 0]), np.interp(e, s, r["xz"][:, 1])]) - p; l = np.hypot(*v)
                if l > 3: arms.setdefault(r["name"], []).append((v / l, r["width"], r, 1 if d > 0 else -1))
        if len(arms) >= 2: pts.append(dict(p=p, arms=arms, names=frozenset(arms)))
    tree = STRtree(shapely.points([q["p"] for q in pts])); used = set(); out = []
    for i, q in enumerate(pts):                                                 # merge dual-carriageway duplicates
        if i in used: continue
        near = [j for j in tree.query(shapely.Point(q["p"]).buffer(32)) if j not in used and len(pts[j]["names"] & q["names"]) >= 2] or [i]
        used.update(near); P = np.array([pts[j]["p"] for j in near]); c = P.mean(0); arms = {}
        for j in near:
            for n, a in pts[j]["arms"].items(): arms.setdefault(n, []).extend(a)
        out.append(dict(p=c, arms=arms, names=frozenset(arms), spread=float(np.hypot(*(P - c).T).max())))
    return out

def apply_stores(P, index, AD, BB, say):
    """street-by-street corrections researched by hand (pipeline/stores/*.json): shops that closed or never had a street door go, real ones are added or confirmed, with their sign colours"""
    import glob, json
    full = lambda n: re.sub(r"[^a-z0-9\u0370-\uffff]", "", unicodedata.normalize("NFKD", n or "").encode("ascii", "ignore").decode().lower().replace("&", "and")) or (n or "").strip()
    def like(a, b): return a == b or min(len(a), len(b)) >= 5 and (a.startswith(b) or b.startswith(a)) or min(len(a), len(b)) >= 7 and (a in b or b in a)
    byst = collections.defaultdict(list)
    for (n, st), xz in AD.items(): byst[st].append((n, xz))
    def where(e):
        if e.get("x") is not None and e.get("z") is not None: return (e["x"], e["z"])
        st = nstreet(e["street"]); n = e.get("no")
        if n is None: return None
        n = int(re.match(r"\d+", str(n))[0]); p = AD.get((n, st))
        if p: return p
        c = sorted((abs(m - n) + (6 if (m - n) % 2 else 0), m, xz) for m, xz in byst.get(st, ()) if abs(m - n) <= 14); return c[0][2] if c else None
    G = collections.defaultdict(list)
    for i, q in enumerate(P): q["fn"] = full(q["name"]); G[(int(q["p"][0] // 64), int(q["p"][1] // 64))].append(i)
    dead, cnt = set(), collections.Counter(); ip = np.array([t[0] for t in index]); ifn = [full(t[1]) for t in index]; idead = set()
    def near(p, R):
        a, b = int(p[0] // 64), int(p[1] // 64)
        return [i for x in range(a - 1, a + 2) for z in range(b - 1, b + 2) for i in G.get((x, z), ()) if i not in dead and math.hypot(P[i]["p"][0] - p[0], P[i]["p"][1] - p[1]) < R]
    def same(e, p, name, R=62):
        a = (int(re.match(r"\d+", str(e["no"]))[0]), nstreet(e["street"])) if e.get("no") is not None else None; f = full(name); return [i for i in near(p, R) if like(P[i]["fn"], f) and (a is None or P[i]["adr"] is None or P[i]["adr"] == a or math.hypot(P[i]["p"][0] - p[0], P[i]["p"][1] - p[1]) < 24)]
    def forget(p, name):
        f = full(name)
        for i in np.flatnonzero(np.hypot(*(ip - np.array(p)).T) < 62): 
            if like(ifn[i], f): idead.add(int(i))
    for f in sorted(glob.glob(str(Path(__file__).parent / "stores" / "*.json"))):
        for e in json.load(open(f)):
            p = e.get("at") or where(e)                    # "at": [x, z] on the pavement in front of the door, for corner buildings whose address point is not on the front
            if p is None or not (BB[0] < p[0] < BB[2] and BB[1] < p[1] < BB[3]): cnt["outside or no address"] += 1; continue
            adr = (int(re.match(r"\d+", str(e["no"]))[0]), nstreet(e["street"])) if e.get("no") is not None else None
            if e["op"] == "close":
                m = same(e, p, e["name"])
                for i in m:
                    if not P[i].get("ok"): dead.add(i)
                forget(p, e["name"]); cnt["closed" if m else "close: not found"] += 1; continue
            if e["op"] == "vacant":
                for i in near(p, 40):
                    if P[i]["adr"] == adr and adr and not P[i].get("ok"): dead.add(i)
                q = dict(p=np.array(p), name="", cf=1.1, ty="vacant", w=1.3, adr=adr, ap=np.array(p), ok=1, fn="")
            else:
                m = same(e, p, e["name"]) + [i for i in (same(e, p, e["was"]) if e.get("was") else []) ]
                if e.get("only") and adr:
                    for i in near(p, 45):
                        if P[i]["adr"] == adr and i not in m and not P[i].get("ok"): dead.add(i)
                at = P[m[0]]["p"] if m and math.hypot(P[m[0]]["p"][0] - p[0], P[m[0]]["p"][1] - p[1]) < 30 and not e.get("at") else np.array(p); old = [P[i] for i in m]
                for i in m: dead.add(i)
                if e.get("was"): forget(p, e["was"])
                forget(p, e["name"]); ty = e["type"] if e["type"] in TI else (old[0]["ty"] if old else "gift"); q = dict(p=np.array(at, float), name=clean(e["name"]), cf=1.2, ty=ty, w=1.5, adr=adr or (old[0]["adr"] if old else None), ap=np.array(p, float), ok=1, fn=full(e["name"]), sg=None)
                if e.get("bg") and e.get("fg") or e.get("zh"): q["sg"] = [e.get("bg"), e.get("fg"), e.get("style"), e.get("zh")]
                if e.get("w"): q["fw"] = float(np.clip(e["w"], 3, 40))
                index.append((np.array(at, float), e["name"], .97, {"restaurant": "restaurant", "cafe": "coffee_shop", "bar": "bar", "fastfood": "fast_food_restaurant", "clothing": "fashion_and_apparel_store", "bakery": "food_and_beverage_store", "grocery": "food_and_beverage_store"}.get(ty, "specialty_store"), None, f"{e['no']} {e['street']}" if e.get("no") is not None else None, (ty, 1))); cnt["confirmed" if old else "added"] += 1
            P.append(q); G[(int(q["p"][0] // 64), int(q["p"][1] // 64))].append(len(P) - 1)
    P[:] = [q for i, q in enumerate(P) if i not in dead]; n0 = len(ip); index[:] = [t for i, t in enumerate(index) if i not in idead or i >= n0]; say("researched stores:", dict(cnt))

GONE = re.compile(r"nordstrom|\bsears\b|hudson.?s bay|la baie|saks (fifth|off)|^the source\b|gamestop|^forever 21|bed bath|gcms notes|^gateway newstands? *$", re.I)      # chains that have left the city, and listings that are no shop

def main():
    wait_for_memory(4)
    t0 = time.time(); say = lambda *a: print(f"[{time.time()-t0:6.1f}]", *a, flush=True)
    A = [int(v) for v in sys.argv[1:5]]; BB = tuple(A) if len(A) == 4 else (TX0 * TILE, TZ0 * TILE, (TX1 + 1) * TILE, (TZ1 + 1) * TILE)
    N, alleys, cyc, tram = load_roads(); say("roads", len(N), len(alleys))
    X = intersections(N); say("intersections", len(X))
    def cross(a, b):
        c = [q["p"] for q in X if a in q["names"] and b in q["names"]]; return np.mean(c, 0) if c else None
    hoods = []
    for lab, lang, st, a, b in HOODS:
        p, q = cross(st, a), cross(st, b)
        if p is None or q is None: print("  hood?", lab, "|", st, "|", a, p is not None, "|", b, q is not None); continue
        hoods.append((lab, lang, st, p, q))
    def hood_at(street, p, pad=25):
        for lab, lang, st, a, b in hoods:
            if st != street: continue
            d = b - a; L = np.hypot(*d); t = np.dot(p - a, d) / L
            if -pad < t < L + pad: return lab, lang
        return None
    inb = lambda p, m=150: BB[0] - m <= p[0] <= BB[2] + m and BB[1] - m <= p[1] <= BB[3] + m
    N = [r for r in N if inb(r["xz"][len(r["xz"]) // 2], 400)]; X = [q for q in X if inb(q["p"], 0)]
    # ------------------------------------------------------------ places
    T = overture("place", ["geometry", "names", "confidence", "operating_status", "addresses", "basic_category", "taxonomy"], BB); PX = shapely.get_coordinates(wkb_to_local(T["geometry"].to_pylist()))
    rows = zip(PX, T["names"].to_pylist(), T["confidence"].to_pylist(), T["operating_status"].to_pylist(), T["addresses"].to_pylist(), T["basic_category"].to_pylist(), T["taxonomy"].to_pylist())
    P, index = [], []
    for p, nm, cf, st, ad, bc, tx in rows:
        n = (nm or {}).get("primary")
        if not n or st in ("permanently_closed", "temporarily_closed") or GONE.search(n): continue
        a = ((ad or [{}])[0] or {}).get("freeform"); tp = (tx or {}).get("primary"); m = TAX[tp] if tp in TAX else BASIC.get(bc); index.append((p, n, cf, bc, tp, a, m))
        if not m or cf < .33: continue
        ty, w = m
        if BIGNAMES.search(n): w = 1.2; ty = "pharmacy" if PHARM.search(n) else "liquor" if re.search("lcbo|beer store", n, re.I) else "grocery" if ty == "grocery" and not re.search("walmart|costco|superstore", n, re.I) else ty if ty in ("clothing", "books") else "bigbox"
        up = bool(UPPER.search(a or "")); P.append(dict(p=p, name=clean(n), cf=cf, ty=ty, w=w * (.25 if up else 1), adr=parse_addr(a)))
    say("places", len(P), "of", T.num_rows); del T, rows
    T = overture("address", ["geometry", "street", "number"], BB); AX = shapely.get_coordinates(wkb_to_local(T["geometry"].to_pylist())); AD, cache = {}, {}
    for (x, z), s, n in zip(AX, T["street"].to_pylist(), T["number"].to_pylist()):
        m = re.match(r"\d+", n or "")
        if not m: continue
        if s not in cache: cache[s] = nstreet(s)
        AD.setdefault((int(m[0]), cache[s]), (x, z))
    say("addresses", len(AD)); del T, AX
    for q in P:
        q["ap"] = AD.get(q["adr"]) if q["adr"] else None
        if q["ap"] is not None and math.hypot(q["ap"][0] - q["p"][0], q["ap"][1] - q["p"][1]) > 90: q["ap"] = None
    apply_stores(P, index, AD, BB, say); del AD; gc.collect()
    # ------------------------------------------------------------ buildings and frontages
    T = overture("building", ["geometry", "class", "height", "num_floors", "is_underground"], BB); cls = np.array([c or "" for c in T["class"].to_pylist()]); hgt = np.array([h or 0 for h in T["height"].to_pylist()], float); nfl = np.array([h or 0 for h in T["num_floors"].to_pylist()], float); ug = np.array([bool(u) for u in T["is_underground"].to_pylist()])
    idx = np.flatnonzero(~ug & ~np.isin(cls, ["roof", "shed", "garage", "garages", "carport", "outbuilding", "greenhouse", "shelter", "static_caravan", "toilets"]))
    geo = wkb_to_local(T["geometry"].take(idx).to_pylist()); cls, hgt, nfl = cls[idx], hgt[idx], nfl[idx]; del T; gc.collect()
    geo = np.array([max(shapely.get_parts(g), key=lambda q: q.area) if g.geom_type != "Polygon" else g for g in geo], dtype=object); say("buildings", len(geo))
    BT = STRtree(geo); rl = np.array([shapely.LineString(r["xz"]) for r in N], dtype=object); RT = STRtree(rl)
    pp = shapely.points(np.array([q["p"] for q in P])); app = shapely.points(np.array([q["ap"] if q["ap"] is not None else q["p"] for q in P]))
    cand = np.zeros(len(geo), bool); cand[BT.query(pp, "dwithin", 28.0)[1]] = True; cand[BT.query(app, "dwithin", 22.0)[1]] = True
    house = np.isin(cls, ["detached", "house", "semidetached_house"]); near = np.zeros(len(geo), bool); near[BT.query(rl[[i for i, r in enumerate(N) if r["cls"] in ("primary", "secondary", "tertiary")]], "dwithin", 24.0)[1]] = True
    cand |= near & ~house; say("candidate buildings", cand.sum())
    E = []                                                                     # bi, ax, az, bx, bz, nx, nz, L
    for bi in np.flatnonzero(cand):
        c = shapely.get_coordinates(shapely.orient_polygons(geo[bi].simplify(.15)).exterior); d = np.diff(c, axis=0); l = np.hypot(d[:, 0], d[:, 1])
        for k in np.flatnonzero(l >= 2.4): E.append((bi, *c[k], *c[k + 1], d[k, 1] / l[k], -d[k, 0] / l[k], l[k]))
    E = np.array(E); say("edges", len(E))
    o = (E[:, 1:3] + E[:, 3:5]) / 2 + E[:, 5:7] * .25; first = {}
    for c0 in range(0, len(E), 20000):                                         # nearest roughly parallel street within 95 m of each edge
        sl = slice(c0, c0 + 20000); ray = shapely.linestrings(np.stack([o[sl], o[sl] + E[sl, 5:7] * 95.0], 1)); ei, ri = RT.query(ray, "intersects"); dist = shapely.distance(shapely.points(o[sl][ei]), shapely.intersection(ray[ei], rl[ri])) + .25; ei = ei + c0
        for k in np.argsort(dist, kind="stable"):
            e = int(ei[k])
            if e in first: continue
            c = N[ri[k]]["xz"]; m = np.argmin(np.hypot(*(c - (o[e] + E[e, 5:7] * dist[k])).T)); v = c[min(len(c) - 1, m + 1)] - c[max(0, m - 1)]; v = v / (np.hypot(*v) or 1)
            if abs(v[0] * E[e, 5] + v[1] * E[e, 6]) < .62: first[e] = (int(ri[k]), float(dist[k]))
        del ray, ei, ri, dist
    es = np.array(sorted(first)); D = np.array([first[e][1] for e in es]); W = np.array([N[first[e][0]]["width"] for e in es]); say("edges facing a street", len(es))
    bad = np.zeros(len(es), bool); ebi = E[es][:, 0].astype(int)
    for c0 in range(0, len(es), 20000):                                        # another building in between: not a street frontage
        q = es[c0:c0 + 20000]; seg = shapely.linestrings(np.stack([o[q], o[q] + E[q, 5:7] * np.maximum(1, D - W / 2 - .5)[c0:c0 + 20000, None]], 1)); hi, hb = BT.query(seg, "intersects"); bad[c0 + hi[hb != ebi[c0 + hi]]] = True
    F = []
    for k in np.flatnonzero(~bad):
        e = es[k]; r = N[first[e][0]]; f = dict(b=int(E[e, 0]), a=E[e, 1:3].copy(), e=E[e, 3:5].copy(), n=E[e, 5:7].copy(), L=E[e, 7], r=r, walk=float(D[k] - W[k] / 2), st=nstreet(r["name"]), pl=[], main=r["cls"] in ("primary", "secondary", "tertiary"))
        f["u"] = (f["e"] - f["a"]) / f["L"]; F.append(f)
    say("frontages", len(F)); del E, first
    # ------------------------------------------------------------ match places to frontages
    FT = STRtree(shapely.linestrings([[f["a"], f["e"]] for f in F])); hit = collections.defaultdict(set)
    for pts, rad in ((pp, 30.0), (app, 26.0)):
        for a, b in zip(*FT.query(pts, "dwithin", rad)): hit[int(a)].add(int(b))
    def segd(f, p):
        s = float(np.clip((p[0] - f["a"][0]) * f["u"][0] + (p[1] - f["a"][1]) * f["u"][1], 0, f["L"])); q = f["a"] + f["u"] * s; return math.hypot(q[0] - p[0], q[1] - p[1]), s
    nm = 0
    for i, q in enumerate(P):
        best = None
        for j in hit.get(i, ()):
            f = F[j]; d1, s1 = segd(f, q["p"]); d2, s2 = segd(f, q["ap"]) if q["ap"] is not None else (30., s1); inside = d1 < 30 and shapely.contains(geo[f["b"]], pp[i]); c = min(d1 * (.35 if inside else 1), d2 * .8 + 1.5)
            if q["adr"] and q["adr"][1] != f["st"]: c += 14
            c += min(8, max(0, f["walk"] - 6) * .2)
            if best is None or c < best[0]: best = (c, j, s1 if d1 < 14 or d2 > 25 else s2)
        if best and best[0] < 26: F[best[1]]["pl"].append((best[2], q)); nm += 1
    say("matched", nm, "of", len(P))
    # ------------------------------------------------------------ retail continuity: share of shop frontage on this side of the street within 65 m
    by = collections.defaultdict(list); NOSHOP = {"church", "chapel", "cathedral", "school", "university", "college", "hospital", "library", "parking", "industrial", "warehouse", "fire_station", "government", "train_station", "detached", "synagogue", "mosque", "temple", "kindergarten", "dormitory", "civic", "public", "stadium", "museum"}
    for j, f in enumerate(F):
        f["shop"] = sum(q["w"] * q["cf"] for _, q in f["pl"]) > .42; f["m"] = (f["a"] + f["e"]) / 2
        if f["walk"] < 9: by[f["r"]["name"]].append(j)
    infill = 0
    for name, js in by.items():
        M = np.array([F[j]["m"] for j in js]); Nn = np.array([F[j]["n"] for j in js]); S = np.array([F[j]["shop"] for j in js], float); L = np.array([min(F[j]["L"], 25) for j in js])
        for a, j in enumerate(js):
            f = F[j]; k = (np.hypot(*(M - M[a]).T) < 65) & (Nn @ Nn[a] > .7); f["dens"] = float((S[k] * L[k]).sum() / L[k].sum()); c = cls[f["b"]]
            if not f["shop"] and f["dens"] > (.5 if f["main"] else .62) and f["walk"] < 7.5 and geo[f["b"]].area < 1300 and 3.4 < f["L"] < 24 and c not in NOSHOP and not (c in ("house", "semidetached_house", "terrace") and f["dens"] < .72): f["infill"] = True; infill += 1
    say("infill frontages", infill)
    # ------------------------------------------------------------ allocate slots along each frontage
    rgen = np.random.default_rng(7); slots, full = [], {}
    for f in F:
        if not f["pl"] and not f.get("infill"): continue
        L = f["L"]; b = f["b"]; dens = f.get("dens", 0); seen, nums, cs = set(), collections.Counter(), []
        for s, q in sorted(f["pl"], key=lambda t: -t[1]["w"] * t[1]["cf"]):
            k = key_name(q["name"]); num = q["adr"][0] if q["adr"] else -1
            if k in seen and (k or not q.get("ok")): continue
            seen.add(k); cs.append([s, q, q["w"] * q["cf"] * (1 if nums[num] == 0 or num < 0 or q.get("ok") else .55 if L > 12 else .3)]); nums[num] += 1
        cs.sort(key=lambda t: -t[2]); strong = [c for c in cs if c[2] > .3]; tall = hgt[b] > 22 or nfl[b] > 6; plaza = f["walk"] > 14; base = 5.6 if f["walk"] < 9 else 7.5
        if not strong and (plaza or not f.get("infill")): continue
        fill = f.get("infill") or L < 15 or (dens > .45 and not tall and L < 60) or (len(strong) * base > L * .5 and L < 90)
        want = lambda q: q.get("fw") or (WIDE.get(q["ty"], base) if L > 9 else base)
        cap = max(1, int(L / 4.2)); pick, used = [], 0.
        for c in strong:
            w = min(want(c[1]), L)
            if len(pick) < cap and used + w * .72 <= L: pick.append(c); used += w
        items = [[c[0], want(c[1]), c[1]] for c in pick]; free = L - sum(i[1] for i in items)
        if fill and (free > base * .75 or not items):
            extra = max(1, int(round(free / base))); rest = [c for c in cs if not any(c is p for p in pick) and c[2] > .12]
            for g in np.linspace(L * .5 / extra, L * (1 - .5 / extra), extra): items.append([float(g), base, rest.pop(0)[1] if rest and rgen.random() < .8 else None])
        items.sort(key=lambda t: t[0]); w = np.array([i[1] for i in items]) * rgen.uniform(.9, 1.12, len(items))
        if fill or w.sum() > L: w *= L / w.sum(); pos = np.cumsum(w) - w / 2
        else:                                                                    # isolated shops in a big frontage: keep near their positions, no overlap
            pos = np.array([np.clip(i[0], a / 2, L - a / 2) for i, a in zip(items, w)])
            for _ in range(8):
                for k in range(1, len(pos)):
                    ov = (w[k] + w[k - 1]) / 2 - (pos[k] - pos[k - 1])
                    if ov > 0: pos[k] += ov / 2; pos[k - 1] -= ov / 2
                pos = np.clip(pos, w / 2, L - w / 2)
        ring = shapely.get_coordinates(geo[b].exterior); rs = (ring - f["a"]) @ f["u"]; rd = (ring - f["a"]) @ f["n"]
        for k, (s, _, q) in enumerate(items):
            if w[k] < 1.6: continue
            m = (rs > pos[k] - w[k] / 2 - .2) & (rs < pos[k] + w[k] / 2 + .2) & (rd < .6); off = float(max(0, rd[m].max())) if m.any() else 0.
            slots.append(dict(c=f["a"] + f["u"] * pos[k] + f["n"] * off, n=f["n"], w=float(w[k]), q=q, f=f, b=b, side=False, first=k == 0, last=k == len(items) - 1)); full.setdefault(b, []).append(slots[-1])
    say("slots", len(slots), "named", sum(s["q"] is not None for s in slots))
    fb = collections.defaultdict(list)                                          # corner shops continue around the corner
    for f in F: fb[f["b"]].append(f)
    add = []
    for b, S in full.items():
        for f in fb[b]:
            if f["pl"] or f.get("infill") or f["walk"] > 7: continue
            for s in S:
                g = s["f"]
                if g is f or abs(np.dot(g["n"], f["n"])) > .5: continue
                for flag, pg in (("last", g["e"]), ("first", g["a"])):
                    if not s[flag] or s.get("wrapped"): continue
                    da, de = np.hypot(*(f["a"] - pg)), np.hypot(*(f["e"] - pg))
                    if min(da, de) < 1.2:
                        w = min(f["L"], 7.0); s["wrapped"] = True; add.append(dict(c=f["a"] + f["u"] * (w / 2) if da < de else f["e"] - f["u"] * (w / 2), n=f["n"], w=w, q=s["q"], f=f, b=b, side=True, first=False, last=False))
    slots += add; say("corner returns", len(add))
    # ------------------------------------------------------------ building height behind the shop: lidar 2-4 m inside the wall
    C = np.array([s["c"] for s in slots]); Nn = np.array([s["n"] for s in slots]); H = np.full(len(slots), np.nan); tk = np.floor(C / TILE).astype(int)
    for tx, tz in np.unique(tk, axis=0):
        m = np.flatnonzero((tk == (tx, tz)).all(1)); x0, z0 = tx * TILE - 8, tz * TILE - 8; ds = raster("dsm", x0, z0, x0 + TILE + 16, z0 + TILE + 16); ds -= raster("dtm", x0, z0, x0 + TILE + 16, z0 + TILE + 16); q = [np.floor(C[m] - Nn[m] * dep - [x0, z0]).astype(int) for dep in (1.6, 2.6, 4.0)]
        with np.errstate(all="ignore"): H[m] = np.nanmedian(np.array([ds[a[:, 1], a[:, 0]] for a in q]), 0)
    for s, h in zip(slots, H): s["h"] = float(np.clip(h if np.isfinite(h) and h > 2.6 else hgt[s["b"]] or nfl[s["b"]] * 3.4 or 6.5, 2.8, 25))
    say("heights")
    if os.environ.get("SLOTS_JSON"):                                            # list of every shop front, for checking names against the real street
        import json; json.dump([dict(st=s["f"]["r"]["name"], no=(s["q"]["adr"] or [0])[0] if s["q"] else 0, x=round(float(s["c"][0])), z=round(float(s["c"][1])), w=round(float(s["w"]), 1), name=s["q"]["name"] if s["q"] else "", ty=s["q"]["ty"] if s["q"] else "", cf=round(s["q"]["cf"], 2) if s["q"] else 0, nx=round(float(s["n"][0]), 2), nz=round(float(s["n"][1]), 2)) for s in slots if not s["side"]], open(os.environ["SLOTS_JSON"], "w"), ensure_ascii=False)
    write_tiles(slots, X, N, alleys, cyc, STRtree(tram), hood_at, division_names(), geo, BT, BB, say)
    write_index(index, N, BB, say)

def load_cafes():
    """CafeTO permits (Toronto Open Data): [(x, z, curb-lane?, operator)]"""
    import sqlite3, struct
    f = RAW / "opendata/cafeto-curb-lane-parklet-cafe-locations/Cafe_TO_Locations_-_4326.gpkg"
    if not f.exists(): return []
    out = []
    for g, ty, n in sqlite3.connect(f"file:{f}?mode=ro", uri=True).execute('select geom, INTERVENTION_TYPE, OPERATOR_NAME from "Cafe TO Locations - 4326"'):
        if not g: continue
        env = {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}[(g[3] >> 1) & 7]; q = shapely.from_wkb(g[8 + env:])
        if q.is_empty: continue
        q = q.centroid; x, z = ll_to_local(q.x, q.y); out.append((float(x), float(z), "curb" in (ty or "").lower(), n or ""))
    return out
GRID = {d: ((i * 45 - 17 - 90) % 360) for i, d in enumerate(["N", "NE", "E", "SE", "S", "SW", "W", "NW"])}    # sign directions follow the street grid (17 deg west of true north); azimuth = atan2(dz, dx)
def load_billboards():
    """Third Party Sign Inventory (Toronto Open Data, MTM zone 10 NAD27): [(x, z, azimuth, w, h, kind 0 roof 1 ground 2 wall 3 pedestal, tech 0 static 1 trivision 2 digital, light)]"""
    import io, zipfile, xlrd
    f = RAW / "opendata/signs-third-party-sign-inventory/2012_Third_Party_Sign_Inventory.zip"
    if not f.exists(): return []
    t = Transformer.from_crs(7991, 26917, always_xy=True); out, seen = [], set(); Z = zipfile.ZipFile(f)
    for n in Z.namelist():
        if not re.search(r"WARD \d+\.xls$", n): continue
        S = xlrd.open_workbook(file_contents=Z.read(n), logfile=io.StringIO()).sheet_by_index(0)
        for i in range(5, S.nrows):
            r = [str(v).strip() for v in S.row_values(i)]
            try: X, Y = (float(re.sub(r"[^\d.]", "", r[k])) for k in (5, 6))
            except ValueError: continue
            if not (2.9e5 < X < 3.4e5 and 4.82e6 < Y < 4.87e6): continue
            e, nn = t.transform(X, Y); x, z = e - E0, N0 - nn; v = [float(k) for k in re.findall(r"\d+(?:\.\d+)?", r[3])]
            if "m" in r[3].lower(): a = v[0] if v else 18.6; a = a if a > 5 else a * 4; h = max(2.2, math.sqrt(a / 2)); w = a / h
            elif len(v) >= 2: h, w = sorted((v[0] * .3048, v[1] * .3048))
            else: h, w = 3.05, 6.1
            kind = {"g": 1, "w": 2, "p": 3}.get(r[7][:1].lower(), 0); tech = r[8].lower(); tk = 2 if re.search("digit|video|led|electr", tech) else 1 if "tri" in tech else 0
            if kind == 3 and w > 4: w, h = 1.5, 1.5
            for d in re.findall(r"\b(NE|NW|SE|SW|N|S|E|W)\b", r[9].upper()) or ["S"]:
                k = (int(x // 3), int(z // 3), d)
                if k in seen: continue
                seen.add(k); out.append((x, z, math.radians(GRID[d]), min(w, 20), min(h, 14), kind, tk, 0 if "no" in r[10].lower() else 1))
    return out

def division_names():
    T = [t for t in overture("division_area", ["geometry", "names", "subtype"]).to_pylist() if t["subtype"] in ("neighborhood", "macrohood", "microhood") and t["names"]]
    return [t["names"]["primary"] for t in T], wkb_to_local([t["geometry"] for t in T])

# ================================================================ output
F_NAMED, F_SIDE, F_CORNER, F_MAIN, F_PLAZA, F_SDOOR, F_TALL, F_PATIO, F_CURB = (1 << i for i in range(9))
def write_tiles(slots, X, N, alleys, cyc, tram, hood_at, dan, geo, BT, BB, say):
    OUT.mkdir(parents=True, exist_ok=True); tiles = collections.defaultdict(lambda: collections.defaultdict(list)); tof = lambda x, z: (math.floor(x / TILE), math.floor(z / TILE)); inr = lambda t: TX0 <= t[0] <= TX1 and TZ0 <= t[1] <= TZ1
    core = lambda t: CORE[0] <= t[0] <= CORE[1] and CORE[2] <= t[1] <= CORE[3]
    for s in slots:
        x, z = s["c"]; q = s["q"]; f = s["f"]; h = hood_at(f["r"]["name"], s["c"]); v = hash2(int(x * 10), int(z * 10))
        fl = (F_NAMED if q else 0) | (F_SIDE if s["side"] else 0) | (F_CORNER if s["first"] or s["last"] else 0) | (F_MAIN if f["main"] else 0) | (F_PLAZA if f["walk"] > 14 else 0) | (F_TALL if s["h"] > 16 else 0)
        if not s["side"] and s["h"] > 5.6 and f["walk"] < 9 and 5.0 < s["w"] < 9.5 and v % 100 < 42: fl |= F_SDOOR
        ty = q["ty"] if q else ("vacant" if v % 7 == 0 else "")
        s["i"] = len(tiles[tof(x, z)]["slots"]); tiles[tof(x, z)]["slots"].append((x, z, math.atan2(s["n"][1], s["n"][0]), s["w"], s["h"], TI[ty] if ty else 255, fl, f["walk"], (q["name"] or None) if q else None, LANG.index(h[1]) if h else 0, q.get("sg") if q else None))
    # --- patios: each CafeTO permit goes to the best food shop within 30 m
    caf = load_cafes(); FS = [s for s in slots if s["q"] and s["q"]["ty"] in ("restaurant", "cafe", "bar", "fastfood", "bakery") and not s["side"]]; pats = {}
    if caf and FS:
        KT = STRtree(shapely.points([s["c"] for s in FS]))
        for x, z, curb, n in caf:
            k = [(float(np.hypot(*(FS[i]["c"] - (x, z)))) - (40 if key_name(FS[i]["q"]["name"])[:6] == key_name(n)[:6] else 0), i) for i in KT.query(shapely.Point(x, z), "dwithin", 30)]
            if k: pats[id(FS[min(k)[1]])] = pats.get(id(FS[min(k)[1]]), 0) | (F_CURB if curb else F_PATIO)
    for s in slots:
        x, z = s["c"]; t = tiles[tof(x, z)]["slots"]
        if id(s) in pats: t[s["i"]] = t[s["i"]][:6] + (t[s["i"]][6] | pats[id(s)],) + t[s["i"]][7:]
    say("patios", len(pats), "of", len(caf))
    # --- billboards: base height above ground from lidar
    bb = [b for b in load_billboards() if BB[0] <= b[0] < BB[2] and BB[1] <= b[1] < BB[3]]; by = collections.defaultdict(list)
    for b in bb: by[tof(b[0], b[1])].append(b)
    for (tx, tz), L in by.items():
        x0, z0 = tx * TILE - 8, tz * TILE - 8; ds = raster("dsm", x0, z0, x0 + TILE + 16, z0 + TILE + 16); dt = raster("dtm", x0, z0, x0 + TILE + 16, z0 + TILE + 16)
        for x, z, a, w, h, kind, tk, li in L:
            i, j = int(z - z0), int(x - x0); p = np.array([x, z])
            if kind == 0 or kind == 2:
                k = BT.query(shapely.Point(x, z), "dwithin", 14.0)
                if not len(k): kind = 1
                else:
                    g = geo[min(k, key=lambda q: geo[q].distance(shapely.Point(x, z)))]; n = np.array([math.cos(a), math.sin(a)])
                    if kind == 2:                                               # wall sign: slide to the wall of the building that faces that way
                        cc = shapely.get_coordinates(shapely.orient_polygons(g).exterior); best = None
                        for u, v in zip(cc[:-1], cc[1:]):
                            d = v - u; l = np.hypot(*d)
                            if l > 3: m = np.array([d[1], -d[0]]) / l; q = m @ n - .02 * np.hypot(*((u + v) / 2 - p)); best = max(best, (q, l, *((u + v) / 2 + m * .15), math.atan2(m[1], m[0]))) if best else (q, l, *((u + v) / 2 + m * .15), math.atan2(m[1], m[0]))
                        if best and best[0] > .3: p = np.array(best[2:4]); a = best[4]; w = min(w, best[1] - .3); h = min(h, w)
                    elif not g.contains(shapely.Point(x, z)): c = g.representative_point(); q = shapely.shortest_line(shapely.Point(x, z), g.buffer(-1.2) if g.buffer(-1.2).area > 4 else c); p = shapely.get_coordinates(q)[-1]
            i, j = int(np.clip(p[1] - z0, 4, TILE + 11)), int(np.clip(p[0] - x0, 4, TILE + 11)); gy = dt[i, j]; w4 = ds[i - 4:i + 5, j - 4:j + 5]; rf = float(np.nanpercentile(w4, 55) - gy) if np.isfinite(gy) and np.isfinite(w4).any() else 7.
            base = max(3, rf) + 1.6 if kind == 0 else (np.clip(rf - h - .8, 2.4, 9) if kind == 2 else 4.6 if kind == 1 else 1.0)
            tiles[(tx, tz)]["bill"].append((p[0], p[1], a, w, h, min(base, 120), kind | tk << 2 | li << 4))
    say("billboards", len(bb))
    # --- street name posts, stop / one-way
    sig = overture("infrastructure", ["geometry", "class"], BB); c = np.array(sig["class"].to_pylist()); m = np.flatnonzero(np.isin(c, ["traffic_signals", "stop"])); sg = shapely.centroid(wkb_to_local(sig["geometry"].take(m).to_pylist())); c = c[m]; del sig
    TS, ST = STRtree(sg[c == "traffic_signals"]), STRtree(sg[c == "stop"]); dn, dg = dan; DT = STRtree(dg); rk = {"primary": 3, "secondary": 3, "trunk": 3, "tertiary": 2, "residential": 1, "unclassified": 1, "living_street": 1, "pedestrian": 0}
    onb = lambda x, z, r=.35: len(BT.query(shapely.Point(x, z), "dwithin", r)) > 0; nposts = 0
    for q in X:
        p = q["p"]; tl = tof(*p); arms = q["arms"]; ex = q["spread"]
        if not inr(tl): continue
        a, b = sorted(arms, key=lambda n: -max(rk.get(k[2]["cls"], 0) * 100 + k[1] for k in arms[n]))[:2]
        if all(rk.get(k[2]["cls"], 0) == 0 for n in (a, b) for k in arms[n]): continue
        ua, wa = arms[a][0][0], max(k[1] for k in arms[a]); ub, wb = arms[b][0][0], max(k[1] for k in arms[b]); det = abs(ua[0] * ub[1] - ua[1] * ub[0])
        signal = len(TS.query(shapely.Point(p), "dwithin", 28 + ex)) > 0; hd = hood_at(a, p, 12) or hood_at(b, p, 12); lab = hd[0] if hd else ""
        if not lab:
            k = list(DT.query(shapely.Point(p), "within")); lab = dn[min(k, key=lambda i: dg[i].area)].upper() if k else ""
        modern = signal or hash2(int(p[0]), int(p[1])) % 100 < (38 if core(tl) else 30); sp = 0
        if det > .35:
            for sa, sb in ((1, 1), (-1, -1), (1, -1), (-1, 1)):
                if sp >= (2 if signal else 1): break
                x, z = p + (ua * sa * (wb / 2 + 1.5 + ex) + ub * sb * (wa / 2 + 1.5 + ex)) * (1 if det > .8 else 1.15)
                if onb(x, z): continue
                sp += 1; nposts += 1; tiles[tl]["posts"].append((x, z, math.atan2(ua[1], ua[0]), math.atan2(ub[1], ub[0]), a, b, (1 if modern else 0) | (2 if signal else 0) | ((LANG.index(hd[1]) if hd else 0) << 2), lab))
        for n in arms:
            other = max(k[1] for nn in arms if nn != n for k in arms[nn])
            for u, w, r, sgn in arms[n]:
                if r["cls"] == "pedestrian": continue
                right = np.array([-u[1], u[0]]); inbound = r["oneway"] == 0 or r["oneway"] * sgn < 0
                if not signal and inbound:                                      # stop sign on the approaching driver's right, facing them
                    c0 = p + u * (other / 2 + 3 + ex); x, z = c0 - right * (w / 2 + .9)
                    if len(ST.query(shapely.Point(c0), "dwithin", 9)) and not onb(x, z): tiles[tl]["regs"].append((x, z, math.atan2(u[1], u[0]), 0, 0))
                if r["oneway"] and not inbound and hash2(int(p[0] * 7), int(p[1] * 3)) % 10 < 8:     # one-way street leaves here: arrow for the cross traffic (front face: arrow to the right)
                    x, z = p + u * (other / 2 + 1.2 + ex) + right * (w / 2 + 1.0)
                    if not onb(x, z): tiles[tl]["regs"].append((x, z, math.atan2(right[1], right[0]), 1, 0))
    say("posts", nposts); CT = STRtree(cyc)
    for r in N:                                                                 # 2 speed limit 3 no parking 4 no stopping 6 bike route
        c = r["xz"]; s = cumlen(c); L = s[-1]
        if r["cls"] == "pedestrian" or L < 60: continue
        mainr = r["cls"] in ("primary", "secondary", "tertiary"); hv = hash2(int(c[0, 0]), int(c[0, 1])) % 97; items = [(L * .28 if mainr else L * .35, 2 if hv % 3 else 6)]
        items += [(d, 3 + (hash2(int(d), hv) % 3 == 0)) for d in np.arange(38 + hv % 17, L - 25, 62 if mainr else 78)]
        for d, ty in items:
            if ty == 6 and not len(CT.query(shapely.Point(c[len(c) // 2]), "dwithin", 14)): continue
            for side in ((1, -1) if (mainr or ty == 3) and not r["oneway"] else (1,)):
                dd = min(L - 12, d + (9 if side < 0 else 0)); x, z = np.interp(dd, s, c[:, 0]), np.interp(dd, s, c[:, 1]); e = min(L, dd + 3); v = np.array([np.interp(e, s, c[:, 0]) - x, np.interp(e, s, c[:, 1]) - z]); v /= np.hypot(*v) or 1
                rt = np.array([-v[1], v[0]]) * side; x, z = np.array([x, z]) + rt * (r["width"] / 2 + .7); tl = tof(x, z); face = -v * side * (r["oneway"] or 1)
                if inr(tl) and not onb(x, z): tiles[tl]["regs"].append((x, z, math.atan2(face[1], face[0]), ty, int(r["speed"] or (40 if mainr else 30)) if ty == 2 else 0))
    T = overture("infrastructure", ["geometry", "class", "source_tags"], BB); m = [i for i, k in enumerate(T["class"].to_pylist()) if k == "bus_stop"]; g = shapely.centroid(wkb_to_local(T["geometry"].take(m).to_pylist())); tg = T["source_tags"].take(m).to_pylist(); del T; RT = STRtree([shapely.LineString(r["xz"]) for r in N])
    for p, k in zip(g, tg):                                                     # 7 streetcar stop 8 bus stop
        k = dict(k or []); x, z = p.x, p.y; tl = tof(x, z)
        if not inr(tl) or "TTC" not in (k.get("operator", "") + k.get("network", "")): continue
        c = N[int(RT.nearest(p))]["xz"]; i = int(np.argmin(np.hypot(*(c - (x, z)).T))); v = c[min(len(c) - 1, i + 1)] - c[max(0, i - 1)]; v = v / (np.hypot(*v) or 1); off = np.array([x, z]) - c[i]; face = -v * (np.sign(v[0] * off[1] - v[1] * off[0]) or 1)
        tiles[tl]["regs"].append((x, z, math.atan2(face[1], face[0]), 7 if len(tram.query(p, "dwithin", 16)) else 8, 0))
    say("regulatory signs", sum(len(t["regs"]) for t in tiles.values()))
    # --- laneway graffiti: walls within 6 m of alleys, dense in Queen West / Kensington / Ossington
    HOT = [(-1080, -600, 330), (-1150, -1350, 260), (-820, -1330, 220), (-2300, -760, 380), (-1700, -700, 420), (-3600, -300, 350), (400, -1650, 300)]; ng = 0; rg = np.random.default_rng(3)
    for name, c in alleys:
        p = c[len(c) // 2]
        if not core(tof(*p)): continue
        heat = max([.10] + [.95 if name.startswith(("Rush", "Graffiti")) else .6 * (math.hypot(p[0] - a, p[1] - b) < q) for a, b, q in HOT]); s = cumlen(c)
        for d in np.arange(3, s[-1], 4.6):
            for side in (1, -1):
                if rg.random() > heat: continue
                at = lambda e: np.array([np.interp(e, s, c[:, 0]), np.interp(e, s, c[:, 1])]); o = at(d); v = at(min(d + 1, s[-1])) - at(min(d + 1, s[-1]) - 1); v /= np.hypot(*v) or 1; rt = np.array([-v[1], v[0]]) * side; best = None
                for bi in BT.query(shapely.LineString([o, o + rt * 6]), "intersects"):
                    cc = shapely.get_coordinates(geo[bi].exterior)
                    for a, b in zip(cc[:-1], cc[1:]):
                        dd = b - a; l = np.hypot(*dd); dn_ = rt[0] * dd[1] - rt[1] * dd[0]
                        if l < 2.5 or abs(dn_) < 1e-6: continue
                        t_ = ((a[0] - o[0]) * dd[1] - (a[1] - o[1]) * dd[0]) / dn_; u_ = ((a[0] - o[0]) * rt[1] - (a[1] - o[1]) * rt[0]) / dn_
                        if 0 < t_ < 6 and 0 <= u_ <= 1 and (best is None or t_ < best[0]): best = (t_, u_, a, dd / l, l)
                if not best or best[0] < .8: continue
                _, u_, a, dv, l = best; w = min(l - .2, rg.uniform(2.2, 5.2)); q = a + dv * np.clip(u_ * l, w / 2 + .1, l - w / 2 - .1); n = np.array([dv[1], -dv[0]]); n = -n if n @ rt > 0 else n
                if abs(n @ rt) > .7: q = q + n * .04; tiles[tof(*q)]["graf"].append((*q, math.atan2(n[1], n[0]), w, rg.uniform(1.6, 2.7), int(rg.integers(256)))); ng += 1
    say("graffiti panels", ng); tot = 0; ang = lambda a: (np.round(np.mod(np.array(a, float), 2 * np.pi) / (2 * np.pi) * 65536).astype(np.int64) & 65535).astype(np.uint16)
    if BB[0] == TX0 * TILE:
        for f in OUT.glob("*_*.bin"): f.unlink()
    for (tx, tz), t in sorted(tiles.items()):
        if not inr((tx, tz)) or not (BB[0] <= tx * TILE and (tx + 1) * TILE <= BB[2] and BB[1] <= tz * TILE and (tz + 1) * TILE <= BB[3]): continue
        names, ni, arr, signs = [], {}, {}, []
        def nid(s):
            if s is None: return 65535
            if s not in ni: ni[s] = len(names); names.append(s)
            return ni[s]
        q = lambda v, o: np.clip(np.round((np.array(v, float) - o * TILE) * 60), 0, 65535).astype(np.uint16); u8 = lambda v, k=1: (np.array(v, float) * k).round().clip(0, 255).astype(np.uint8)
        if t["slots"]:
            c = list(zip(*sorted(t["slots"], key=lambda s: (round(s[2], 1), s[0])))); arr.update(x=q(c[0], tx), z=q(c[1], tz), dir=ang(c[2]), w=np.round(np.array(c[3]) * 100).astype(np.uint16), h=u8(c[4], 10), type=u8(c[5]), flags=np.array(c[6], np.uint16), walk=u8(c[7], 10), name=np.array([nid(s) for s in c[8]], np.uint16), lang=u8(c[9])); SG = [g for g in c[10] if g]; signs = [json.loads(k) for k in dict.fromkeys(json.dumps(g) for g in SG)]; arr["sg"] = np.array([signs.index(g) if g else 65535 for g in c[10]], np.uint16)
        if t["posts"]: c = list(zip(*t["posts"])); arr.update(px=q(c[0], tx), pz=q(c[1], tz), pa=ang(c[2]), pb=ang(c[3]), na=np.array([nid(s) for s in c[4]], np.uint16), nb=np.array([nid(s) for s in c[5]], np.uint16), pf=u8(c[6]), ph=np.array([nid(s) for s in c[7]], np.uint16))
        if t["regs"]: c = list(zip(*t["regs"])); arr.update(rx=q(c[0], tx), rz=q(c[1], tz), rd=ang(c[2]), rt=u8(c[3]), rv=u8(c[4]))
        if t["graf"]: c = list(zip(*t["graf"])); arr.update(gx=q(c[0], tx), gz=q(c[1], tz), gd=ang(c[2]), gw=u8(c[3], 40), gh=u8(c[4], 40), gs=u8(c[5]))
        if t["bill"]: c = list(zip(*t["bill"])); arr.update(bx=q(c[0], tx), bz=q(c[1], tz), bd=ang(c[2]), bw=u8(c[3], 10), bh=u8(c[4], 10), by=np.round(np.array(c[5], float) * 20).astype(np.uint16), bt=u8(c[6]))
        f = OUT / f"{tx}_{tz}.bin"; write_gz(f, pack_arrays(dict(names=names, signs=signs), arr)); tot += f.stat().st_size
    say("tiles", len(tiles), "bytes", tot)

# ================================================================ search index (public-facing places only; no home businesses or individual practitioners)
SKIP = {"home_service", "real_estate_service", "professional_service", "atm", "attorney_or_law_firm", "corporate_or_business_office", "building_or_construction_service", "manufacturer", "supplier_or_distributor", "b2b_service", "b2b_transportation_and_storage_service", "b2b_office_and_professional_service", "design_service", "media_service", "wholesaler", "b2b_industrial_and_machine_service",
        "behavioral_or_mental_health_clinic", "legal_service", "security_service", "event_or_party_service", "financial_service", "technical_service", "condominium", "storage_facility", "b2b_energy_and_utility_service", "taxi_or_ride_share_service", "family_service", "social_or_community_service", "surgery", "specialized_health_care", "research_institute", "political_organization", "geographic_entities", "river", "lake", "mountain", "apartment", "private_lodging", "housing_or_property_service", "sport_league", "sport_team", "youth_organization", "labor_union", "psychic_advising", "astrological_advising", "spiritual_advising", "tutoring_service", "printing_service", "diagnostics_imaging_or_lab_service", "health_care", "medical_service", None}
def write_index(index, N, BB, say):
    if BB[0] != TX0 * TILE: return
    best = {}
    for p, n, cf, bc, tp, a, m in index:
        if bc in SKIP or (m is None and tp in TAX and tp != "gas_station") or cf < .62 or not (TX0 * TILE <= p[0] < (TX1 + 1) * TILE and TZ0 * TILE <= p[1] < (TZ1 + 1) * TILE): continue
        n = re.sub(r"[\U0001F000-\U0001FFFF\uFE0F\u200d\n\t]", "", n).strip()[:44]; k = (key_name(n), int(p[0] // 60), int(p[1] // 60))
        if n and (k not in best or best[k][2] < cf): best[k] = (p, n, cf, bc, a)
    V = sorted(best.values(), key=lambda v: (int(v[0][0] // 256), int(v[0][1] // 256), v[1])); cats = sorted({v[3] for v in V}); ci = {c: i for i, c in enumerate(cats)}; st, si, num, sid = [], {}, [], []
    for v in V:
        a = ADDR.match(v[4] or ""); s = a and a[2].strip()
        if not a or len(s) > 30: num.append(0); sid.append(65535); continue
        k = nstreet(s)
        if k not in si: si[k] = len(st); st.append(s)
        num.append(min(65535, int(a[1]))); sid.append(si[k])
    ST = {}
    for r in N: c = r["xz"]; ST.setdefault(r["name"], []).append((cumlen(c)[-1], *c[len(c) // 2]))
    sn, sx, sz = [], [], []
    for k in sorted(ST):                                                        # a street's search target: its segment nearest the length-weighted middle
        o = np.array(ST[k]); m = np.average(o[:, 1:], 0, o[:, 0]); j = np.argmin(np.hypot(*(o[:, 1:] - m).T)); sn.append(k); sx.append(o[j, 1]); sz.append(o[j, 2])
    P = np.array([v[0] for v in V]); q = lambda a, o: np.round(a - o * TILE).clip(0, 65535).astype(np.uint16)
    write_gz(OUT / "index.bin", pack_arrays(dict(cats=cats, streets="\n".join(st), names="\n".join(v[1] for v in V), roads="\n".join(sn), x0=TX0 * TILE, z0=TZ0 * TILE),
        dict(x=q(P[:, 0], TX0), z=q(P[:, 1], TZ0), cat=np.array([ci[v[3]] for v in V], np.uint16), num=np.array(num, np.uint16), st=np.array(sid, np.uint16), rx=q(np.array(sx), TX0), rz=q(np.array(sz), TZ0))))
    say("index", len(V), "places", len(sn), "streets", (OUT / "index.bin").stat().st_size)

if __name__ == "__main__": main()
