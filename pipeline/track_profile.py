"""Stations along the smoothed streetcar tracks with the height of the track bed over the terrain (0 level, 0.15 raised, 12 m ramps between), as build_ground_tracks.finish lays them."""
import numpy as np
from common import *
RAMP = 12.0
def offsets(step=2.0):
    """points, bed height over the terrain, track number, metres along the track"""
    P, U, C, Q = [], [], [], []
    for n, (l, runs) in enumerate(zip(json.loads((RAW / "tram_lines.json").read_text()), json.loads((RAW / "track_levels.json").read_text()))):
        l = np.array(l); L = np.r_[0, np.cumsum(np.hypot(*np.diff(l, axis=0).T))]; s = np.linspace(0, L[-1], max(2, int(round(L[-1] / step)) + 1)); u = np.zeros(len(s)); T = lambda f: f * f * (3 - 2 * f)
        for a, e in runs:
            k = (s >= a) & (s <= e); up = np.ones(k.sum())
            if a > .3: up = np.minimum(up, T(np.clip((s[k] - a) / RAMP, 0, 1)))
            if e < L[-1] - .3: up = np.minimum(up, T(np.clip((e - s[k]) / RAMP, 0, 1)))
            u[k] = up * .15
        P.append(np.c_[np.interp(s, L, l[:, 0]), np.interp(s, L, l[:, 1])]); U.append(u); C.append(np.full(len(s), n)); Q.append(s)
    return np.vstack(P), np.concatenate(U), np.concatenate(C), np.concatenate(Q)
