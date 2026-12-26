"""Hand-written route list for build_transit.py. via: 'Street A / Street B' crossings, station names, or (x, z[, radius]) local metres.
One leg = a closed loop for single-ended streetcars and buses; two legs (out, back) for double-ended trains. head = seconds between vehicles."""
DW, BVW, MAIN, DIST = (-5389, -1470, 12), (2208, -3858, 60), (6769, -5278, 14), (2416, -967, 12)
SPA, BATH, SCL, UN = (-1394, -2714, 12), (-2008, -2641, 14), (-568, -5024, 14), (639, -355, 14)
EXH, NEV, LBR, HUM = (-2264, 728, 16), (8462, -3650, 30), (-12570, 5858, 14), (-7368, 1421, 16)

def tram(id, name, signs, via, head, veh="flexity", color="#da251d", **k):
    """signs[0] outbound, signs[1] after the turn-back stage index given by the '|' marker in via"""
    t = via.index("|"); v = via[:t] + via[t + 1:]
    return dict(id=id, name=name, graph="tram", mode="streetcar", veh=veh, color=color, head=head, legs=[dict(sign=signs[0], sign2=signs[1], turn=t - 1, via=v + [v[0]])], **k)
def rail(id, name, mode, graph, veh, color, stations, head, signs, rev, **k):
    st = k.pop("stops", [s for s in stations if isinstance(s, str)])
    return dict(id=id, name=name, graph=graph, mode=mode, veh=veh, color=color, head=head, stops=st, legs=[dict(sign=signs[0], via=stations), dict(sign=signs[1], via=stations[::-1], reverse=rev)], **k)

L1 = ["Vaughan Metropolitan Centre", "Highway 407", "Pioneer Village", "York University", "Finch West", "Downsview Park", "Sheppard West", "Wilson", "Yorkdale", "Lawrence West", "Glencairn", "Cedarvale", "St. Clair West", "Dupont", "Spadina", "St. George", "Museum", "Queen's Park", "St. Patrick", "Osgoode", "St. Andrew", "Union", "King", "Queen", "TMU", "College", "Wellesley", "Bloor-Yonge", "Rosedale", "Summerhill", "St. Clair", "Davisville", "Eglinton", "Lawrence", "York Mills", "Sheppard-Yonge", "North York Centre", "Finch"]
L2 = ["Kipling", "Islington", "Royal York", "Old Mill", "Jane", "Runnymede", "High Park", "Keele", "Dundas West", "Lansdowne", "Dufferin", "Ossington", "Christie", "Bathurst", "Spadina", "St. George", "Bay", "Bloor-Yonge", "Sherbourne", "Castle Frank", "Broadview", "Chester", "Pape", "Donlands", "Greenwood", "Coxwell", "Woodbine", "Main Street", "Victoria Park", "Warden", "Kennedy"]
L4 = ["Sheppard-Yonge", "Bayview", "Bessarion", "Leslie", "Don Mills"]
L5 = ["Mount Dennis", "Keelesdale", "Caledonia", "Fairbank", "Oakwood", "Cedarvale", "Forest Hill", "Chaplin", "Avenue", "Eglinton", "Mount Pleasant", "Leaside", "Laird", "Sunnybrook Park", "Don Valley", "Aga Khan Park & Museum", "Wynford", "Sloane", "O'Connor", "Pharmacy", "Hakimi Lebovic", "Golden Mile", "Birchmount", "Ionview", "Kennedy"]
L6 = ["Finch West Station", "Sentinel", "Tobermory", "Driftwood", "Jane and Finch", "Norfinch Oakdale", "Signet Arrow", "Emery", "Milvan Rumike", "Duncanwoods", "Rowntree Mills", "Mount Olive", "Stevenson", "Albion", "Martin Grove", "Westmore", "Humber College"]
U = "Toronto Union Station"

ROUTES = [
    tram("504A", "King", ["504A KING to Distillery", "504A KING to Dundas West Stn"], [DW, "Roncesvalles Avenue / Queen Street West", "King Street West / Dufferin Street", "King Street West / Spadina Avenue", "King Street West / Bay Street", "King Street East / Church Street", "King Street East / Parliament Street", DIST, "|", "King Street East / Parliament Street", "King Street East / Church Street", "King Street West / Bay Street", "King Street West / Spadina Avenue", "King Street West / Dufferin Street", "Roncesvalles Avenue / Queen Street West"], 330),
    tram("504B", "King", ["504B KING to Broadview Stn", "504B KING to Dufferin Gate"], [(-3115, 962, 25), "King Street West / Dufferin Street", "King Street West / Spadina Avenue", "King Street West / Bay Street", "King Street East / Church Street", "Queen Street East / Broadview Avenue", BVW, "|", "Queen Street East / Broadview Avenue", "King Street East / Church Street", "King Street West / Bay Street", "King Street West / Spadina Avenue", "King Street West / Dufferin Street"], 330),
    tram("503", "Kingston Rd", ["503 KINGSTON RD to York", "503 KINGSTON RD to Bingham Loop"], [(8158, -4490, 20), "Queen Street East / Broadview Avenue", "King Street East / Church Street", "King Street West / York Street", "|", "King Street East / Church Street", "Queen Street East / Broadview Avenue"], 480),
    rail("1", "Yonge-University", "subway", "subway", "rocket", "#f8c300", L1, 200, ["Finch", "Vaughan Metropolitan Centre"], 139),
    rail("2", "Bloor-Danforth", "subway", "subway", "t1", "#00923f", L2, 200, ["Kennedy", "Kipling"], 138),
    rail("4", "Sheppard", "subway", "subway", "rocket4", "#a21a68", L4, 330, ["Don Mills", "Sheppard-Yonge"], 93),
    rail("5", "Eglinton", "lrt", "light_rail", "freedom", "#ef7622", L5, 270, ["5 EGLINTON to Kennedy", "5 EGLINTON to Mount Dennis"], 62),
    rail("6", "Finch West", "lrt", "light_rail", "citadis", "#969594", L6, 420, ["6 FINCH WEST to Humber College", "6 FINCH WEST to Finch West Stn"], 50),
    rail("LW", "Lakeshore West", "go", "gauge", "go12", "#98002e", [U, "Exhibition", "Mimico", "Long Branch", "@LW"], 900, ["Hamilton", "Union Station"], 330),
    rail("LE", "Lakeshore East", "go", "gauge", "go12", "#e2231a", [U, "Danforth", "Scarborough", "Eglinton", "Guildwood", "Rouge Hill", "@LE"], 900, ["Oshawa", "Union Station"], 330),
    rail("MI", "Milton", "go", "gauge", "go10", "#f57f25", [U, "Kipling", "Dixie", "Cooksville", "@MI"], 1800, ["Milton", "Union Station"], 280),
    rail("KI", "Kitchener", "go", "gauge", "go10", "#00853f", [U, "Bloor", "Weston", "Etobicoke North", "Malton", "@KI"], 1500, ["Bramalea", "Union Station"], 280),
    rail("BR", "Barrie", "go", "gauge", "go10", "#003768", [U, "Downsview Park", "Rutherford", "Maple", "@BR"], 1800, ["Aurora", "Union Station"], 280),
    rail("RH", "Richmond Hill", "go", "gauge", "go10", "#0099c7", [U, "Oriole", "Old Cummer", "Langstaff", "@RH"], 2400, ["Richmond Hill", "Union Station"], 280),
    rail("ST", "Stouffville", "go", "gauge", "go10", "#794500", [U, "Kennedy", "Agincourt", "Milliken", "Unionville", "@ST"], 1800, ["Unionville", "Union Station"], 280),
    rail("UP", "UP Express", "up", "gauge", "upx", "#7c6f5a", [U, "Bloor", "Weston", "Toronto Pearson Terminal 1"], 900, ["Pearson Airport", "Union Station"], 80),
    rail("VIA", "Intercity", "via", "gauge", "via", "#ffcb00", [U, "Guildwood", "Rouge Hill", "@LE"], 2700, ["Montreal", "Toronto"], 190, stops=[U, "Guildwood"]),
    rail("FR", "Freight", "freight", "gauge", "freight", "#777777", ["@NT0", (-500, -4221, 25), "@NT1"], 2700, ["", ""], 500, stops=[]),
]

# streetcar routes that run their normal shape in the current schedule: taken from GTFS (501 follows the Adelaide detour because Queen has no track at the Ontario Line works)
GTRAM = {"501": dict(guest="clrv", prefix="507", head=420), "505": {}, "506": {}, "509": dict(guest="pcc"), "510": {}, "511": {}, "512": {}}
ARTIC = set("7 25 29 35 36 39 41 53 60 63 85 89 96 102 119 129 165 900 902 903 905 924 925 927 929 935 937 939 941 953 960 984 985 986 989 995 996".split())
