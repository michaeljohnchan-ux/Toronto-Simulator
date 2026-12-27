"""RAMP: outlines of the two open ramps of the streetcar tunnels (public/data/transit/portals.json, tools/build-portals.mjs), 2 m wider and 6 m longer at the upper end. OPEN: exactly where the ground is left out. The walls there are drawn by
src/modules/transit/portals.js, so walls and fences of the map are left out (tram_decks.py, relay_wires.py)."""
import shapely
from common import *
RAMP, OPEN = [], []; _f = DATA / "transit" / "portals.json"
for _q in json.loads(_f.read_text()) if _f.exists() else []: _p = np.array(_q["st"]); _e = _p[0] - _p[1]; _p = np.vstack([_p[0] + _e / np.hypot(*_e[:2]) * 6, _p]); RAMP.append(shapely.Polygon(np.vstack([_p[:, :2], _p[::-1, 6:8]])).buffer(2)); OPEN.append(shapely.Polygon(_q["poly"]))
