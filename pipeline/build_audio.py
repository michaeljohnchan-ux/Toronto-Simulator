"""Synthesises every sound the audio module ships (public/audio/*.mp3 + index.json).  Nothing here is a recording.

Physically informed: modal bodies (bells, gongs, wheels, wood, buckets), Poisson trains of impacts and Minnaert bubbles
(rain, waves, gravel, applause), source-filter voices (crowds), firing-order pulse trains (engines, propellers),
N-waves from a tortuous lightning channel (thunder), glide/AM syrinx models (birds), standard spectra (EN 1793-3 traffic noise).

Loops are built on a circular time axis (FFT filters, wrap-around event mixing), then written with PRE seconds of
wrapped audio on both sides, so any loopStart near PRE is seamless whatever delay the decoder leaves in.

  python3 build_audio.py               everything
  python3 build_audio.py rain_ground   only these (others are read from the cache in $TOSIM_AUDIO)
  python3 build_audio.py --report DIR  spectrogram PNGs + level / seam table
"""
import json, os, subprocess, sys, time, zlib
from pathlib import Path
import numpy as np
from scipy import signal as sg, ndimage as nd

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "audio"
CACHE = Path(os.environ.get("TOSIM_AUDIO", "/tmp/claude-0/s/782012760130/scratchpad/audio"))
SR = 44100
PRE = 0.12                      # wrapped audio before and after a loop
TAU = 2 * np.pi
LOOPS, SHOTS = {}, {}           # name -> (fn, opts)


def loop(kbps=96, sr=SR, stereo=True):
    def d(f): LOOPS[f.__name__] = (f, dict(kbps=kbps, sr=sr, stereo=stereo)); return f
    return d


def shot(sheet, n=1):
    """n variations -> name_0..name_{n-1}; fn(rng, i)."""
    def d(f): SHOTS[f.__name__] = (f, dict(sheet=sheet, n=n)); return f
    return d


# ---------------------------------------------------------------- toolbox
def R(name): return np.random.default_rng(zlib.crc32(name.encode()))
def N(sec): return int(round(sec * SR))
def db(x): return 10 ** (np.asarray(x, float) / 20)
def T(n): return np.arange(n) / SR
def snap(f, sec): return np.maximum(1, np.round(np.asarray(f) * sec)) / sec      # nearest frequency that is periodic in the loop


def fftfilt(x, H):
    """Circular LTI filter. H(f) -> gain (real or complex)."""
    n = x.shape[-1]; f = np.fft.rfftfreq(n, 1 / SR); h = np.nan_to_num(H(np.maximum(f, 1e-3))).astype(complex); h[0] = 0
    return np.fft.irfft(np.fft.rfft(x) * h, n)


def noise(n, H, rng, ch=1, coh=0.0):
    """Gaussian noise with magnitude H(f), periodic in n, unit RMS. coh = correlation between channels."""
    f = np.maximum(np.fft.rfftfreq(n, 1 / SR), 1e-3); m = np.nan_to_num(H(f)); m[0] = 0
    def one(): return np.fft.irfft(m * (rng.standard_normal(len(f)) + 1j * rng.standard_normal(len(f))), n)
    if ch == 1: x = one(); return x / x.std()
    mid = one(); y = np.stack([np.sqrt(coh) * mid + np.sqrt(1 - coh) * one() for _ in range(ch)]); return y / y.std()


def pts(p, logf=True):
    """Spectrum from {Hz: dB}, interpolated in log frequency (12 dB/oct skirts outside)."""
    k = np.array(sorted(p)); v = np.array([p[a] for a in sorted(p)], float)
    def H(f):
        l = np.log2(f); y = np.interp(l, np.log2(k), v); y = y - 12 * np.maximum(0, np.log2(k[0]) - l) - 12 * np.maximum(0, l - np.log2(k[-1])); return db(y)
    return H


def third(p):
    """Same, but values are third-octave band levels (density = level - 10 log f)."""
    H = pts(p); return lambda f: H(f) / np.sqrt(f)


def bp(f0, q=1.0, order=2): return lambda f: 1 / np.sqrt(1 + (q * (f / f0 - f0 / f)) ** 2) ** order
def lp(fc, o=2): return lambda f: 1 / np.sqrt(1 + (f / fc) ** (2 * o))
def hp(fc, o=2): return lambda f: 1 / np.sqrt(1 + (fc / f) ** (2 * o))
def mul(*h): return lambda f: np.prod([k(f) for k in h], axis=0)
def res(modes):
    """Sum of 2nd order resonances [(f0, Q, gain)] as a complex response."""
    return lambda f: sum(g / (1 + 1j * q * (f / f0 - f0 / f)) for f0, q, g in modes)


def slow(n, rng, f0, f1, mean=0.0, depth=1.0):
    """Periodic slow random curve with energy between f0 and f1 Hz, unit variance * depth + mean."""
    f = np.fft.rfftfreq(n, 1 / SR); m = (f >= f0) & (f <= f1); k = np.zeros(len(f), complex); c = m.sum()
    if not c: k[1] = 1; c = 1; m[1] = True
    k[m] = (rng.standard_normal(c) + 1j * rng.standard_normal(c)) / np.maximum(f[m], f0) ** 0.5
    x = np.fft.irfft(k, n); return mean + depth * x / x.std()


def add(buf, seg, pos, g=1.0):
    """Circular mix of seg into buf at sample pos. buf (n) or (2,n); g scalar or (gl,gr)."""
    n = buf.shape[-1]; pos = int(pos) % n; L = seg.shape[-1]; i = 0
    if buf.ndim == 2 and seg.ndim == 1: seg = np.outer(np.broadcast_to(g, 2), seg)
    else: seg = seg * g
    while i < L:
        k = min(L - i, n - pos); buf[..., pos:pos + k] += seg[..., i:i + k]; i += k; pos = 0
    return buf


def pan(p):  # -1..1 equal power
    a = (np.asarray(p) + 1) * np.pi / 4; return np.stack([np.cos(a), np.sin(a)])


def grains(n, times, amps, irs, rng, ch=1, spread=1.0):
    """Poisson-style events: each uses one of the impulse responses `irs`. Fast (impulse trains * FFT)."""
    out = np.zeros((ch, n)); kind = rng.integers(0, len(irs), len(times)); pos = (np.asarray(times) * SR).astype(int) % n
    p = pan(rng.uniform(-spread, spread, len(times))) if ch == 2 else np.ones((1, len(times)))
    for k, ir in enumerate(irs):
        m = kind == k; I = np.fft.rfft(np.pad(ir, (0, n - len(ir))))
        for c in range(ch):
            t = np.zeros(n); np.add.at(t, pos[m], np.asarray(amps)[m] * p[c][m]); out[c] += np.fft.irfft(np.fft.rfft(t) * I, n)
    return out if ch == 2 else out[0]


def modal(dur, modes, rng=None, attack=0.0004):
    """[(f, t60, amp)] struck at t = 0."""
    t = T(N(dur)); y = np.zeros(len(t))
    for f, d, a in modes:
        if f < SR * 0.45: y += a * np.exp(-6.91 * t / d) * np.sin(TAU * f * t + (rng.uniform(0, TAU) if rng else 0))
    return y * (1 - np.exp(-t / attack))


def env(dur, p):
    """Piecewise-linear envelope [(t, v)] -> samples."""
    t = T(N(dur)); return np.interp(t, [a for a, _ in p], [b for _, b in p])


def sm(x, ms): return nd.gaussian_filter1d(x, ms * SR / 1000)
def fade(x, a=0.002, b=0.01):
    x = np.array(x, float); i, o = N(a), N(b); w = np.ones(x.shape[-1]); w[:i] *= np.linspace(0, 1, i); w[-o:] *= np.linspace(1, 0, o); return x * w


def glide(f, a, harm=(1.0,), phase=0.0):
    """Harmonic stack following instantaneous frequency f(t) with amplitude a(t); aliasing harmonics fade out."""
    p = TAU * np.cumsum(f) / SR + phase; y = np.zeros(len(f))
    for k, h in enumerate(harm, 1):
        if h: y += h * np.sin(k * p) * np.clip((0.45 * SR - k * f) / 2000, 0, 1)
    return y * a


def nshot(dur, H, rng): return noise(max(N(dur), 64), H, rng)
def cat(*xs): return np.concatenate(xs)
def sil(s): return np.zeros(N(s))
def mix(dur, *items):
    y = np.zeros(N(dur))
    for t, x, g in items:
        i = N(t); k = min(len(x), len(y) - i); y[i:i + k] += x[:k] * g
    return y


def tvbands(n, centers, q, gains, rng, ch=2, coh=0.2):
    """Time-varying spectrum: sum of band noises with periodic gain curves gains[k] (n,)."""
    y = np.zeros((ch, n))
    for c, g in zip(centers, gains): y += noise(n, bp(c, q), rng, ch, coh) * g
    return y


# EN 1793-3 normalised traffic noise spectrum, third-octave dB(A), converted to unweighted
EN = {100: -20, 125: -20, 160: -18, 200: -16, 250: -15, 315: -14, 400: -13, 500: -12, 630: -11, 800: -9, 1000: -8, 1250: -9, 1600: -10, 2000: -11, 2500: -13, 3150: -15, 4000: -16, 5000: -18}
def aw(f):
    f2 = np.asarray(f, float) ** 2; r = 12194 ** 2 * f2 ** 2 / ((f2 + 20.6 ** 2) * np.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2)); return 20 * np.log10(r) + 2.0
TRAFFIC = {**{k: v - aw(k) for k, v in EN.items()}, 63: 3, 50: -2, 31: -12, 8000: -26, 12500: -36}


# ================================================================= BEDS
@loop(96)
def city_near():
    """Arterial a few metres to a block away: EN 1793-3 wash + individual pass-bys with Doppler-shifted engine orders."""
    rng = R("city_near"); D = 24; n = N(D); t = T(n)
    y = noise(n, third({**TRAFFIC, 63: 0, 50: -5, 31: -16}), rng, 2, 0.15) * db(slow(n, rng, .04, .35, 0, 1.6)) * 0.8
    for i in range(26):
        v = rng.uniform(8, 15); d = rng.uniform(9, 45); L = 9.0; tt = np.arange(N(L)) / SR - L / 2; s = v * tt * rng.choice([-1, 1]); r = np.hypot(d, s)
        g = (d / r) ** 1.0 * (12 / d) ** 0.7 * np.hanning(len(tt)) ** .3
        x = noise(len(tt), third({k: q + (3 if k > 700 else 0) - max(0, np.log2(k / 1200)) * d / 25 for k, q in TRAFFIC.items()}), rng) * g
        f0 = rng.uniform(42, 78); f = f0 * (1 + np.sin(0.7 * tt + rng.uniform(0, 6)) * .03) / (1 + (v * s / r) / 343); a = g * rng.uniform(.15, .5)
        x += glide(f, a, [1, .8, .35, .5, .2, .2, .1, .1], rng.uniform(0, 6))
        P = pan(np.clip(s / r * .9, -1, 1)); add(y, P * x * rng.uniform(.5, 1.0) * 1.15, rng.uniform(0, D) * SR)
    return y


@loop(56, 22050)
def city_far():
    """The hum of the city from a quiet yard or 100 m up: air has eaten the highs; a breathing low roar plus faint fans."""
    rng = R("city_far"); D = 24; n = N(D); t = T(n)
    H = pts({20: -14, 40: -3, 63: 0, 125: -2, 250: -7, 500: -13, 1000: -21, 2000: -36, 4000: -58})
    y = noise(n, H, rng, 2, 0.35) * db(slow(n, rng, .04, .25, 0, 1.3))
    y += noise(n, mul(H, bp(180, 1.5)), rng, 2, 0.0) * db(slow(n, rng, .08, .6, -7, 2.5))
    for f, a in [(59.9, .10), (119.8, .07), (178.3, .03), (87.2, .05), (236.1, .02)]:
        y += np.stack([np.sin(TAU * snap(f, D) * t + rng.uniform(0, 6)) for _ in range(2)]) * a * db(slow(n, rng, .04, .2, 0, 2))
    return y


@loop(56, 22050)
def hvac():
    """Rooftop units and vents: blade-pass tones, 120 Hz motor hum with slip beating, broadband flow."""
    rng = R("hvac"); D = 12; n = N(D); t = T(n)
    y = noise(n, pts({40: -8, 80: -2, 160: 0, 315: -2, 630: -6, 1250: -12, 2500: -20, 5000: -31, 9000: -45}), rng, 2, .3) * db(slow(n, rng, .1, 1.0, 0, .5))
    for rpm, bl, a in [(1170, 6, .22), (875, 8, .17), (1140, 9, .1)]:
        b = rpm / 60 * bl
        for k in range(1, 6):
            f = snap(b * k, D); am = 1 + .25 * np.sin(TAU * snap(rpm / 60, D) * t + rng.uniform(0, 6)); y += np.outer(pan(rng.uniform(-.7, .7)) * 1.4, np.sin(TAU * f * t + rng.uniform(0, 6)) * am * a / k ** 1.25)
    for f, a in [(120, .2), (119.5, .08), (240, .09), (360, .05), (480, .02)]: y += np.outer(pan(rng.uniform(-.5, .5)) * 1.4, np.sin(TAU * snap(f, D) * t + rng.uniform(0, 6)) * a)
    return y


@loop(80)
def gardiner():
    """Under the elevated Gardiner: deck-borne rumble, tyre hiss spilling over both edges, axle pairs hitting the expansion joints."""
    rng = R("gardiner"); D = 24; n = N(D)
    y = noise(n, pts({16: -14, 31: -2, 63: 0, 125: -4, 250: -10, 500: -15, 1000: -21, 2000: -31, 4000: -44}), rng, 2, .5) * db(slow(n, rng, .06, .5, 0, 1.4)) * .9
    y += noise(n, third({k: v - max(0, np.log2(k / 900)) * 4 for k, v in TRAFFIC.items()}), rng, 2, 0) * db(slow(n, rng, .08, .8, -9, 2))
    deck = [(rng.uniform(.93, 1.07) * f, d, a) for f, d, a in [(11.5, .9, .6), (23, .7, 1), (38, .5, 1.1), (61, .35, .9), (94, .25, .6), (143, .18, .4), (210, .12, .3), (335, .08, .2), (520, .05, .15)]]
    for i in range(34):
        t0 = rng.uniform(0, D); truck = rng.random() < .14; v = rng.uniform(20, 26); ax = [0, 3.6, 4.9, 12.5, 13.8] if truck else [0, rng.uniform(2.5, 2.95)]; g = rng.uniform(.5, 1) * (1.8 if truck else .9); p = pan(rng.uniform(-.6, .6)); jt = rng.choice([0, .34, .71])
        for j in (0, 1):                      # two joints a span apart
            for a in ax:
                h = modal(.9, [(f * (1 + .02 * j), d, q * rng.uniform(.6, 1.2)) for f, d, q in deck], rng, .003)
                h[:N(.03)] += nshot(.03, bp(700, .8), rng) * np.hanning(N(.03)) * .25
                add(y, h, (t0 + jt + a / v + j * 30 / v) * SR, p * g * .9 * (1 - .35 * j))
    return y


@loop(88)
def highway():
    """Beside the 401 or the DVP: near-continuous tyre roar peaking around 1 kHz, trucks underneath."""
    rng = R("highway"); D = 18; n = N(D)
    H = third({k: v + (4 if 600 < k < 2100 else 0) for k, v in TRAFFIC.items()})
    y = noise(n, H, rng, 2, .1) * .9
    for i in range(40):
        v = rng.uniform(24, 31); d = rng.uniform(14, 48); L = 5.0; tt = np.arange(N(L)) / SR - L / 2; s = v * tt * rng.choice([-1, 1]); r = np.hypot(d, s); g = (d / r) * np.hanning(len(tt)) ** .4 * (16 / d) ** .6
        truck = rng.random() < .2; x = noise(len(tt), H, rng) * g
        if truck: x += glide(rng.uniform(70, 95) / (1 + v * s / r / 343), g * 1.0, [1, .7, .6, .5, .3, .3, .2, .2, .1]) + noise(len(tt), bp(90, .7), rng) * g * .7
        add(y, pan(np.clip(s / r, -.95, .95)) * x * rng.uniform(.5, .9), rng.uniform(0, D) * SR)
    return y


def bubble(rng, f, d, a=1.0, rise=.12):
    """Minnaert bubble: damped sine whose pitch rises as it nears the surface."""
    n = N(d * 1.4); t = T(n); return a * np.sin(TAU * f * (t + rise * t * t / d)) * np.exp(-4.5 * t / d) * (1 - np.exp(-t * f * 2))


@loop(64)
def waves_wall():
    """Harbour water lapping and slapping a concrete wall: slaps, gurgles, trickle-back."""
    rng = R("waves_wall"); D = 22; n = N(D)
    y = noise(n, pts({60: -10, 150: -4, 400: 0, 900: -5, 2000: -13, 5000: -24, 10000: -36}), rng, 2, .1) * db(slow(n, rng, .15, 1.2, -13, 3))
    t0 = 0
    while t0 < D - .4:
        g = rng.uniform(.35, 1) ** 1.3; P = rng.uniform(-.8, .8); L = rng.uniform(.5, 1.1); m = N(L); tt = T(m)
        e = (1 - np.exp(-tt / .035)) * np.exp(-tt / (L * .24)); x = (noise(m, pts({80: -6, 200: 0, 500: -2, 1200: -8, 3000: -16, 8000: -30}), rng) * e + noise(m, bp(3200, .5), rng) * np.exp(-((tt - L * .45) / (L * .25)) ** 2) * .10)
        x[:N(.12)] += modal(.12, [(rng.uniform(85, 130), .09, 1.2), (rng.uniform(180, 260), .06, .6)], rng, .004); add(y, x, t0 * SR, pan(P) * g * 1.5)
        for k in range(rng.integers(14, 46)):
            f = np.exp(rng.normal(np.log(620), .55)); add(y, bubble(rng, f, 14 / f + .012, rng.uniform(.05, .5) * g), (t0 + .05 + abs(rng.normal(.1, .5))) * SR, pan(np.clip(P + rng.normal(0, .25), -1, 1)))
        t0 += rng.gamma(4, .42) + .15
    return y


@loop(72)
def waves_beach():
    """Short, steep Lake Ontario waves (about 3.5 s) on sand: plunge, bore, hissing backwash."""
    rng = R("waves_beach"); D = 25; n = N(D); C = [110, 230, 480, 1000, 2000, 4000, 8000]; E = np.zeros((2, len(C), n)) + db(-24)
    tt = T(N(6.0)); t0 = 0
    while t0 < D - 2.2:
        g = rng.uniform(.45, 1); P = pan(rng.uniform(-.6, .6)) * 1.3
        for k, c in enumerate(C):
            rise = .35 - .03 * k; pk = .9 + .10 * k; dec = [.35, .4, .5, .65, .85, 1.1, 1.2][k]; a = [.8, 1, .95, .75, .5, .3, .16][k]
            e = np.where(tt < pk, np.exp(-((tt - pk) / rise) ** 2), np.exp(-(tt - pk) / dec)); e += [0, 0, .02, .07, .16, .16, .10][k] * np.exp(-((tt - 3.0) / .75) ** 2)
            for ch in (0, 1): add(E[ch, k], e * a * g * P[ch], t0 * SR)
        t0 += rng.normal(3.45, .45)
    y = np.zeros((2, n))
    for k, c in enumerate(C):
        x = noise(n, bp(c, 1.1), rng, 2, .15); ex = 1 + .35 * slow(n, rng, 4, 40); y += x * E[:, k] * np.clip(ex, .1, 3)
    m = 900; y += grains(n, rng.uniform(0, D, m), rng.exponential(.05, m), [bubble(rng, f, .012, 1) for f in np.geomspace(900, 5000, 9)], rng, 2) * np.interp(np.sqrt(E[:, 3]), [0, 1], [.2, 1.6])
    return y


@loop(80)
def leaves():
    """Broadleaf canopy in a breeze: thousands of leaf contacts whose rate and brightness follow the gusts."""
    rng = R("leaves"); D = 18; n = N(D); gust = np.clip(slow(n, rng, .06, .5, 0, 1), -1.6, 1.5); G = db(gust * 4.5)
    C = [350, 800, 1700, 3400, 6500, 11000]; A = db(np.array([-17, -10, -4, 0, -2, -9])); tilt = [-.6, -.3, 0, .15, .5, .8]
    y = sum(noise(n, bp(c, .9), rng, 2, .05) * a * db(gust * 4.5 * (1 + s)) * np.clip(1 + .22 * slow(n, rng, 3, 18), .2, 3) for c, a, s in zip(C, A, tilt))
    m = 16000; tm = rng.uniform(0, D, m); w = np.interp(tm, T(n), G); irs = [nshot(.004 + .001 * k, bp(f, .8), rng) * np.exp(-np.arange(N(.004 + .001 * k)) / (18 + 6 * k)) for k, f in enumerate([2400, 3500, 4800, 6300, 8000])]
    return y + grains(n, tm, rng.exponential(.5, m) * w, irs, rng, 2) * .9


@loop(64, 32000)
def wind():
    """Wind over the ears and round edges: turbulent low end with a wandering, faint aeolian band."""
    rng = R("wind"); D = 22; n = N(D); g = slow(n, rng, .05, .4, 0, 1); q = slow(n, rng, .3, 3, 0, 1)
    y = noise(n, pts({15: -5, 30: 0, 60: -2, 120: -7, 250: -14, 500: -22, 1000: -31, 3000: -46}), rng, 2, .15) * db(g * 3.5 + q * 2.0)
    C = np.geomspace(260, 1100, 7); w = 2.6 + 1.7 * slow(n, rng, .05, .3)
    y += sum(noise(n, bp(c, 5), rng, 2, .4) * np.exp(-(k - w) ** 2 / 1.1) * db(g * 6 - 15) for k, c in enumerate(C))
    y += noise(n, pts({500: -10, 1200: 0, 3000: -4, 7000: -14}), rng, 2, 0) * db(g * 5 + q * 1.5 - 21); return y


@loop(80)
def crickets():
    """August night: fall field crickets (3-pulse chirps near 4.7 kHz), snowy tree crickets in near unison (2.9 kHz), ground cricket trill (7.6 kHz)."""
    rng = R("crickets"); D = 16; n = N(D); y = noise(n, pts({200: -8, 800: 0, 4000: -6, 9000: -16}), rng, 2, .2) * .004
    def pulses(f, npl, rate, pl, h=.12):
        m = N(npl / rate + .01); t = T(m); a = np.zeros(m)
        for k in range(npl): a += np.clip(np.sin(np.pi * np.clip((t - k / rate) / pl, 0, 1)), 0, 1) ** .7 * (.55 + .45 * k / max(1, npl - 1))
        ph = TAU * f * t - 1.2 * np.cos(np.pi * np.clip((t * rate) % 1 / (pl * rate), 0, 1)); return a * (np.sin(ph) + h * np.sin(2 * ph))
    for i in range(9):                          # Gryllus: irregular chirps
        f = rng.normal(4700, 160); per = rng.uniform(.42, .8); P = pan(rng.uniform(-1, 1)); g = rng.uniform(.12, 1) ** 1.6; c = int(D / per)
        for k in range(c):
            if rng.random() < .12: continue
            add(y, pulses(f, 3, 1 / .034, .021), (k + rng.normal(0, .05)) * D / c * SR, P * g * .8)
    c = 38                                      # Oecanthus chorus, synchronised ~2.4 chirps/s
    for i in range(12):
        f = rng.normal(2900, 45); P = pan(rng.uniform(-1, 1)); g = rng.uniform(.1, .5); o = rng.normal(0, .035)
        s = pulses(f, 8, 1 / .0235, .013, .05); [add(y, s, (k * D / c + o + rng.normal(0, .006)) * SR, P * g) for k in range(c)]
    for i in range(5):                          # Allonemobius: soft continuous trill
        f = rng.normal(7600, 200); r = snap(rng.uniform(13, 19), D); t = T(n); a = np.clip(np.sin(TAU * r * t + rng.uniform(0, 6)), 0, 1) ** .8; y += np.outer(pan(rng.uniform(-1, 1)) * rng.uniform(.05, .16), a * np.sin(TAU * snap(f, D) * t) * db(slow(n, rng, .06, .4, 0, 2)))
    return y


VOW = {"a": (730, 1090, 2440), "e": (530, 1840, 2480), "i": (270, 2290, 3010), "o": (570, 840, 2410), "u": (300, 870, 2240), "er": (490, 1350, 1690), "uh": (640, 1190, 2390), "ae": (660, 1720, 2410)}
def voices(rng, D, nv, talk=.45, shout=0.0, sr=16000):
    """nv source-filter talkers on a circular axis: harmonics of a wandering f0 weighted by gliding formants, syllable-rate envelopes, fricative bursts."""
    n = int(D * sr); t = np.arange(n) / sr; out = np.zeros((2, n)); fr = np.zeros((2, N(D))); V = list(VOW.values())
    for i in range(nv):
        male = rng.random() < .5; f0 = rng.normal(118, 14) if male else rng.normal(205, 22); vt = 1.0 if male else 1.16; f0 *= 1 + .9 * shout
        kt, F, A, ON = [], [], [], []; tt = rng.uniform(0, 1.5); start = tt; pitch = []
        while tt < D + start - .8:
            for s in range(rng.integers(4, 13)):       # one phrase
                d = rng.gamma(9, .021); w = rng.uniform(0, .5); v = (np.array(V[rng.integers(len(V))]) * (1 - w) + np.array(V[rng.integers(len(V))]) * w) * vt * rng.normal(1, .07, 3); kt += [tt, tt + d * .4, tt + d * .8]; F += [v, v, v * rng.normal(1, .06, 3)]; a = rng.uniform(.5, 1); A += [a * .15, a, a * .6]; pitch += [1.12 - .02 * s + rng.normal(0, .06)] * 3
                if rng.random() < .38:
                    L = rng.uniform(.04, .11); x = nshot(L, bp(rng.choice([3300, 4800, 6400]) * rng.normal(1, .06), 1.5), rng) * np.hanning(N(L)); add(fr, x * rng.uniform(.02, .09), (tt - .03) * SR, pan(rng.uniform(-1, 1)))
                tt += d
            kt += [tt + .03]; F += [F[-1]]; A += [0]; pitch += [pitch[-1] * .94]; tt += rng.gamma(2, (1 - talk) * 1.0) + .15; kt += [tt - .06]; F += [F[-1]]; A += [0]; pitch += [1.1]
        kt = np.array(kt); F = np.array(F); m = kt < D + start; q = lambda v: np.interp(t + start, kt[m], np.asarray(v)[m], left=0 if v is A else None, right=0 if v is A else None)
        a = nd.gaussian_filter1d(q(A), .012 * sr); f = nd.gaussian_filter1d(q(pitch), .05 * sr) * f0 * (1 + .01 * np.sin(TAU * 5.2 * t + i)); f1, f2, f3 = (nd.gaussian_filter1d(q(F[:, k]), .02 * sr) for k in range(3)); ph = TAU * np.cumsum(f) / sr; x = np.zeros(n)
        for k in range(1, int(4200 / f0) + 1):
            fk = k * f; g = (1 / k ** (1.05 - .45 * shout)) * (1 / np.sqrt((1 - (fk / f1) ** 2) ** 2 + (.13 * fk / f1) ** 2)) * (1 / np.sqrt((1 - (fk / f2) ** 2) ** 2 + (.11 * fk / f2) ** 2) + .15) * (1 / np.sqrt((1 - (fk / f3) ** 2) ** 2 + (.12 * fk / f3) ** 2) + .2); x += np.sin(k * ph + i) * g
        x *= a * (.5 if male else .6) / 4; out += np.outer(pan(rng.uniform(-1, 1)) * rng.uniform(.2, 1) ** 1.3, x)
    return np.stack([sg.resample(o, N(D)) for o in out]), fr


@loop(80)
def crowd():
    """Sidewalk murmur, about 45 unintelligible talkers around you."""
    rng = R("crowd"); D = 22; y, fr = voices(rng, D, 46); n = N(D); y = y / y.std() + fr / fr.std() * .16
    m = 240; tm = np.sort(rng.uniform(0, D, m)); y += grains(n, tm, rng.exponential(.5, m), [mix(.09, (0, modal(.09, [(rng.uniform(90, 160), .05, 1), (rng.uniform(300, 600), .03, .3)], rng), 1), (0, fade(nshot(.02, bp(1800, .6), rng)), .3)) for _ in range(6)], rng, 2) * .55
    return fftfilt(y, pts({60: -8, 120: 0, 1000: 0, 4000: -2, 9000: -6}))


@loop(72)
def stadium():
    """Rogers Centre with the roof open: bowl murmur, a rally roar, applause, 'Let's go Blue Jays' and five claps."""
    rng = R("stadium"); D = 26; n = N(D); t = T(n); y, fr = voices(rng, D, 40, .7, .5); y = y / y.std() * .5
    roar = env(D, [(0, 0), (12.5, 0), (13.3, .5), (14.2, 1), (17, .85), (21, .3), (25.5, 0), (D, 0)])[:n]; roar = sm(roar, 150)
    y += noise(n, pts({150: -14, 350: -3, 700: 0, 1300: -1, 2500: -9, 5000: -20, 9000: -32}), rng, 2, .1) * (db(-17) + roar * 1.6) * np.clip(1 + .1 * slow(n, rng, 2, 9), .3, 2)
    for i in range(70):                          # cheering voices: woo / yeah glides
        L = rng.uniform(.5, 1.6); m = N(L); u = np.linspace(0, 1, m); b = rng.uniform(260, 620); f = b * (1 + rng.uniform(.15, .7) * np.sin(np.pi * u ** .8)); a = np.sin(np.pi * u) ** .6; x = glide(f, a, [1, .7, .4, .22, .12, .06]); add(y, x, rng.normal(15.6, 1.9) * SR, pan(rng.uniform(-1, 1)) * rng.uniform(.03, .16))
    m = 26000; tm = rng.normal(17.2, 2.4, m); irs = [nshot(.012, bp(f, 1.3), rng) * np.exp(-np.arange(N(.012)) / 90) for f in (900, 1150, 1500, 1900, 2400)]; y += grains(n, tm, rng.exponential(.12, m), irs, rng, 2)
    BPM = 116; b = 60 / BPM                      # chant x2: 4 syllables on the beat, then clap clap clap-clap-clap
    for rep in range(3):
        t0 = 1.0 + rep * 8 * b
        for v in range(26):
            male = rng.random() < .65; f0 = (150 if male else 250) * rng.normal(1, .13); o = rng.normal(0, .03); P = pan(rng.uniform(-1, 1)) * rng.uniform(.4, 1) * .10
            for k, (vw, d, pr) in enumerate([("e", .8, 1.0), ("o", .9, 1.12), ("u", .85, 1.05), ("e", .95, .92)]):
                m2 = N(d * b); u = np.linspace(0, 1, m2); f = f0 * pr * (1.03 - .05 * u); F = np.array(VOW[vw]) * (1 if male else 1.15) * (1 + .07 * np.sin(v * 2.4)); q = np.zeros(m2); ph = TAU * np.cumsum(f) / SR
                for h in range(1, int(3500 / f0)): fk = h * f0 * pr; q += np.sin(h * ph) / h ** .7 * (1 / np.hypot(1 - (fk / F[0]) ** 2, .2) * (1 / np.hypot(1 - (fk / F[1]) ** 2, .18) + .2))
                add(y, q / 3 * np.minimum(1, u / .08) * np.minimum(1, (1 - u) / .2), (t0 + k * b + o) * SR, P)
        for c in (4, 5, 6, 6.5, 7):
            m = 420; y += grains(n, t0 + c * b + rng.normal(0, .02, m), rng.exponential(.12, m), irs, rng, 2)
    e = noise(N(2.4), pts({150: -4, 500: 0, 1500: -3, 4000: -14}), rng, 2) * np.exp(-T(N(2.4)) / .42); Y = np.fft.rfft(np.pad(e, ((0, 0), (0, n - e.shape[1])))); w = np.fft.irfft(np.fft.rfft(y) * Y, n)   # bowl reverb
    return y * .7 + w / w.std() * y.std() * .8


def drops(rng, soft):
    o = []
    for k in range(14):
        if soft: f = rng.uniform(2200, 9000); d = rng.uniform(.0015, .006); x = bubble(rng, f, d * 1.6, 1, .05); q = nshot(.0025, bp(f * .8, .5), rng) * np.exp(-np.arange(N(.0025)) / 25); m = max(len(x), len(q)); o.append(np.pad(x, (0, m - len(x))) * .5 + np.pad(q, (0, m - len(q))) * .8)
        else: o.append(modal(.05, [(rng.uniform(280, 700), .035, 1), (rng.uniform(900, 1700), .02, .7), (rng.uniform(2300, 4200), .01, .5)], rng, .0002))
    return o


@loop(96)
def rain_ground():
    """Steady rain on wet pavement: impacts + entrained bubbles near by, shaped hiss far off, a few fat drips."""
    rng = R("rain_ground"); D = 15; n = N(D)
    y = noise(n, pts({150: -22, 400: -14, 1000: -8, 2500: -3, 5000: 0, 9000: -3, 15000: -12}), rng, 2, .08) * db(slow(n, rng, .1, 1, 0, .5)) * .55
    m = 42000; y += grains(n, rng.uniform(0, D, m), np.minimum(rng.pareto(2.6, m), 7) * .16, drops(rng, True), rng, 2)
    m = 340; y += grains(n, rng.uniform(0, D, m), np.minimum(rng.exponential(.3, m), .9), [bubble(rng, f, .022, 1) for f in np.geomspace(700, 2600, 10)], rng, 2); return y


@loop(72)
def rain_roof():
    """Rain drumming on sheet metal / a shelter roof / a car."""
    rng = R("rain_roof"); D = 12; n = N(D); m = 9000; x = grains(n, rng.uniform(0, D, m), np.minimum(rng.pareto(3, m), 2.2) * .5, drops(rng, False), rng, 2)
    x = fftfilt(x, lambda f: .5 + res([(190, 6, 1.2), (330, 7, 1), (540, 8, .8), (870, 8, .6), (1400, 7, .4)])(f)); x /= x.std()
    return x + noise(n, pts({100: -8, 300: 0, 900: -4, 3000: -10, 8000: -20}), rng, 2, .1) * .5


@loop(64, 32000)
def station():
    """Below ground: ventilation, escalator, far-off tunnel rumble."""
    rng = R("station"); D = 18; n = N(D); t = T(n)
    y = noise(n, pts({25: -6, 50: 0, 100: -1, 250: -5, 600: -10, 1500: -18, 4000: -31}), rng, 2, .4) * db(slow(n, rng, .06, .4, 0, 1))
    y += noise(n, pts({30: -4, 70: 0, 160: -5, 400: -16}), rng, 2, .6) * db(np.clip(slow(n, rng, .055, .12, -6, 6), -30, 3))
    for f, a in [(120, .12), (240, .05), (172, .06), (344, .03), (58.5, .08)]: y += np.outer(pan(rng.uniform(-.5, .5)), np.sin(TAU * snap(f, D) * t) * a * 1.4)
    r = 11.5; tick = np.arange(0, D, 1 / snap(r, D)); y += grains(n, tick + rng.normal(0, .003, len(tick)), rng.uniform(.5, 1, len(tick)), [modal(.05, [(520, .03, 1), (1350, .02, .5)], rng) for _ in range(3)], rng, 2, .3) * .12
    return y


# ================================================================= VEHICLE LOOPS
def engine(rng, rpm, cyc, cyl, order_var, exhaust, mech, breath, blow=24, jitter=.05):
    """Four-stroke pulse train: `cyc` whole engine cycles; exhaust = resonances, mech = clatter level."""
    P = 120 / rpm; D = cyc * P; n = N(D); D = n / SR; P = D / cyc; x = np.zeros(n); k = np.zeros(n); a = 1 + rng.uniform(-order_var, order_var, cyl); w = P * blow / 720; tt = np.arange(int(w * SR * 3)) / SR; pt = 1 + rng.normal(0, jitter, cyl)
    gate = np.zeros(n)
    for c in range(cyc):
        for i in range(cyl):
            t0 = (c + (i + rng.normal(0, .004)) / cyl) * P; g = a[i] * (1 + rng.normal(0, jitter)); i0 = int(np.ceil(t0 * SR)); u = (tt + i0 / SR - t0) / w; add(x, g * np.where(u < 1, np.sin(np.pi * np.clip(u, 0, 1)) ** 1.5, -.35 * np.sin(np.pi * np.clip((u - 1) / 2, 0, 1))), i0)
            q = N(.012); add(k, nshot(.012, mul(hp(900), lp(5200)), rng) * np.exp(-np.arange(q) / (SR * .0022)) * g * rng.uniform(.6, 1.2), i0 + N(w * .3)); add(gate, np.hanning(int(w * SR * 2)), i0)
    x = fftfilt(x, exhaust); x /= x.std(); k /= k.std(); br = noise(n, pts({90: -8, 250: 0, 700: -3, 1800: -8, 5000: -20}), rng) * (.5 + gate / max(gate.max(), 1e-9)); return x + k * mech + br * breath


def car_exh(b): return lambda f: res([(b, 1.6, .55), (b * 2.1, 2.5, .9), (b * 3.3, 3, .9), (b * 5.2, 4, .7), (b * 8, 4, .5), (b * 13, 3, .3)])(f) * lp(1500, 1.5)(f)


@loop(48, 32000, False)
def engine_800(): return engine(R("e0"), 800, 14, 4, .10, car_exh(62), .16, .20)
@loop(48, 32000, False)
def engine_1800(): return engine(R("e1"), 1800, 30, 4, .08, car_exh(78), .13, .24)
@loop(48, 32000, False)
def engine_3200(): return engine(R("e2"), 3200, 52, 4, .07, car_exh(96), .13, .30)
@loop(48, 32000, False)
def engine_5200(): return engine(R("e3"), 5200, 80, 4, .06, car_exh(120), .16, .38)


@loop(56, 32000, False)
def bus_diesel():
    """Inline-six diesel at 1100 rpm: combustion clatter over a low firing order, turbo and fan."""
    y = engine(R("bus"), 1100, 26, 6, .14, lambda f: res([(55, 1.5, 1), (110, 2, 1), (165, 3, .7), (290, 3, .5), (520, 3, .35), (950, 3, .2)])(f) * lp(2200, 1)(f), .55, .5, 30, .1); n = len(y); t = T(n); D = n / SR
    return y + .10 * np.sin(TAU * snap(1650, D) * t + .8 * np.sin(TAU * snap(9.17, D) * t)) + noise(n, bp(420, .8), R("busf")) * .4


@loop(64, 32000, False)
def loco():
    """GO MP40 (16-cylinder two-stroke, about 45 Hz firing groups) plus head-end-power set, radiator fans."""
    rng = R("loco"); y = engine(rng, 315, 11, 32, .22, lambda f: res([(42, 2, 1), (84, 2, .9), (130, 3, .6), (260, 3, .5), (480, 3, .25), (900, 2, .15)])(f) * lp(1800, 1)(f), .35, .5, 60, .12); n = len(y); t = T(n); D = n / SR
    for k, a in zip(range(1, 8), [.35, .3, .2, .16, .1, .06, .04]): y += a * np.sin(TAU * snap(90 * k, D) * t + k)
    return y + noise(n, pts({100: -6, 300: 0, 800: -4, 2500: -14, 6000: -28}), rng) * .8


@loop(64, SR, False)
def tyre():
    """One car at about 45 km/h on dry asphalt: tread-block band around 1 kHz, air pumping above, road texture below."""
    rng = R("tyre"); n = N(6); H = third({50: -14, 100: -10, 200: -9, 400: -5, 630: -1, 1000: 0, 1600: -2, 2500: -7, 4000: -13, 8000: -22, 12500: -31}); y = noise(n, H, rng) * np.clip(1 + .12 * slow(n, rng, 2, 14), .5, 1.6); t = T(n)
    return y + noise(n, bp(snap(72, 6), 18), rng) * .28 + noise(n, bp(940, 10), rng) * .16


@loop(64, SR, False)
def tyre_wet():
    """Same car in the rain: spray adds a bright 2 to 8 kHz tear."""
    rng = R("tyre_wet"); n = N(5); H = third({80: -18, 200: -13, 500: -7, 1000: -3, 2000: -1, 4000: 0, 6300: -1, 10000: -6, 15000: -14}); return noise(n, H, rng) * np.clip(1 + .16 * slow(n, rng, 4, 40), .4, 1.8)


@loop(64, SR, False)
def tram_roll():
    """Steel wheels in a concrete track bed: 250 to 900 Hz roar, wheel-flat flutter, corrugation tone, rail welds."""
    rng = R("tram_roll"); D = 7; n = N(D); t = T(n); wh = snap(5.6, D)
    y = noise(n, pts({25: -9, 45: -2, 90: -5, 200: -4, 400: 0, 750: -1, 1300: -8, 2500: -16, 5000: -26, 10000: -40}), rng) * (1 + .18 * np.sin(TAU * wh * t) + .10 * np.sin(TAU * 2 * wh * t + 1)) * db(slow(n, rng, .3, 3, 0, 1))
    y += noise(n, bp(610, 14), rng) * .35 * np.clip(1 + .5 * slow(n, rng, .5, 6), 0, 3)
    clack = [mix(.3, (0, modal(.3, [(48 * r, .2, 1.2), (118 * r, .13, 1), (410 * r, .07, .7), (930 * r, .05, .35), (1900 * r, .03, .2)], rng, .0008), 1), (0, fade(nshot(.01, bp(2500, .6), rng)), .3)) for r in (1, 1.06, .95)]
    for t0 in (.7, 2.45, 4.2, 5.95):
        for a, g in ((0, 1), (.21, .85), (.9, .55), (1.11, .5)): add(y, clack[rng.integers(3)], (t0 + a) * SR, g * 1.1)
    return y


@loop(48, 32000, False)
def tram_motor():
    """Traction drive at 30 km/h (played faster and slower with speed): gear mesh, motor slot harmonics, PWM sidebands."""
    rng = R("tram_motor"); D = 3; n = N(D); t = T(n); y = np.zeros(n); fm = 1.2 * np.sin(TAU * snap(3.3, D) * t)
    for f, a in [(155, .3), (310, .35), (622, 1), (1244, .5), (1866, .22), (1488, .45), (1488 + 66, .22), (1488 - 66, .22), (2976, .12), (2210, .2), (2210 + 104, .1), (2210 - 104, .1)]: y += a * np.sin(TAU * snap(f, D) * t + rng.uniform(0, 6) + fm * f / 1500) * (1 + .12 * slow(n, rng, .4, 5))
    return y + noise(n, bp(900, .7), rng) * .22


@loop(64, SR, False)
def squeal():
    """Wheel squeal on a tight curve: stick-slip locks on to axial wheel modes, jumps between them, and drops out."""
    rng = R("squeal"); D = 8; n = N(D); t = T(n); y = np.zeros(n); wob = np.cumsum(slow(n, rng, .3, 6, 0, 1)) / SR
    for f, a, h in [(1185, 1.0, (1, .55, .5, .25, .18, .1, .06)), (2230, .75, (1, .4, .3, .15)), (3480, .5, (1, .3, .1)), (4790, .32, (1, .2))]:
        g = np.clip(slow(n, rng, .15, 2.2, -.2, 1), 0, 1.6); g = sm(g, 25) * (1 + .3 * np.sin(TAU * snap(rng.uniform(22, 48), D) * t)); wob2 = slow(n, rng, .3, 5); wob2 = np.cumsum(wob2 - wob2.mean()) / SR * TAU * f * .0016
        for k, q in enumerate(h, 1): y += a * q * g * np.sin(TAU * k * snap(f, D) * t + k * wob2)
    grind = noise(n, pts({500: -10, 1500: 0, 4000: -2, 9000: -8, 14000: -18}), rng) * np.clip(slow(n, rng, .3, 5, .5, .4), 0, 2); return y + grind * .28


@loop(64, SR, False)
def subway_roll():
    """Train in a tunnel: wheel roar, traction hum, paired axle clacks over joints."""
    rng = R("subway_roll"); D = 7; n = N(D); t = T(n)
    y = noise(n, pts({30: -4, 60: 0, 125: -2, 250: -3, 500: -1, 1000: -4, 2000: -11, 4000: -20, 9000: -36}), rng) * db(slow(n, rng, .2, 4, 0, 1.2))
    for f, a in [(388, .16), (776, .1), (1164, .07), (516, .07)]: y += a * np.sin(TAU * snap(f, D) * t + .8 * np.sin(TAU * snap(1.7, D) * t))
    c = modal(.35, [(39, .25, 1.4), (88, .2, 1.1), (230, .1, .9), (610, .06, .6), (1500, .035, .4)], rng, .001)
    for t0 in np.arange(0, D - .01, D / 6):
        for a, g in ((0, 1), (.115, .9), (.40, .7), (.515, .65)): add(y, c, (t0 + a) * SR, g * 1.2 * rng.uniform(.8, 1.1))
    return y


def prop(rng, D, bpf, nh, slope, det, extra=(), hiss=.3, order=1.0):
    n = N(D); t = T(n); y = np.zeros(n)
    for e, dt in enumerate(det):
        for k in range(1, nh + 1): y += np.sin(TAU * snap(bpf * k * (1 + dt), D) * t + rng.uniform(0, 6)) * db(-slope * np.log2(k)) * order
    for f, a in extra: y += a * np.sin(TAU * snap(f, D) * t + .6 * np.sin(TAU * snap(6, D) * t))
    return y / y.std() + noise(n, pts({80: -5, 250: 0, 800: -4, 2500: -10, 7000: -20}), rng) * hiss


@loop(56, 32000, False)
def turboprop():
    """Dash 8-400 at climb power: two six-blade props at 1020 rpm (102 Hz) beating slowly, turbine whine."""
    return prop(R("q400"), 5, 102, 16, 5.2, (0, .0042), ((3120, .07), (4310, .05), (1870, .04)), .75)
@loop(48, 32000, False)
def floatplane():
    """Beaver-like piston single: two-blade prop near its tip limit over a nine-cylinder radial."""
    D = 4; rng = R("float"); y = prop(rng, D, 73, 24, 3.2, (0,), (), .35); x = engine(rng, 2190, 73, 9, .15, lambda f: res([(80, 1.5, 1), (165, 2, .9), (330, 3, .6), (700, 3, .3)])(f) * lp(2500, 1)(f), .2, .3); return y + sg.resample(x, N(D)) * .8
@loop(48, 32000, False)
def helicopter():
    """Air ambulance on approach: four-blade slap at 26 Hz with a tail-rotor whine."""
    rng = R("heli"); D = 3; n = N(D); t = T(n); y = np.zeros(n); r = snap(26.3, D)
    for k in range(int(D * r)): u = T(N(.03)); add(y, (np.exp(-((u - .008) / .0025) ** 2) - .7 * np.exp(-((u - .014) / .004) ** 2)) * (1 + .08 * np.sin(k * np.pi / 2)), k / r * SR)
    y = fftfilt(y, lambda f: res([(26, 1, .8), (55, 1.2, 1), (110, 1.5, 1), (240, 2, .6), (600, 2, .3)])(f)); y /= y.std(); wash = noise(n, pts({80: -6, 300: 0, 1000: -5, 4000: -16}), rng) * (1 + .7 * np.cos(TAU * r * t)) * .5
    return y + wash + sum(a * np.sin(TAU * snap(f, D) * t) for f, a in ((548, .3), (1096, .16), (1644, .1), (5200, .05)))


@loop(48, 32000, False)
def ferry_engine():
    """Island ferry: slow diesels felt through the deck, wash alongside."""
    rng = R("ferry"); y = engine(rng, 720, 18, 8, .1, lambda f: res([(38, 2, 1), (48, 3, 1), (96, 3, .8), (150, 4, .5), (310, 4, .25)])(f) * lp(900, 1)(f), .10, .25, 40, .06); n = len(y); return y + noise(n, pts({100: -8, 400: 0, 1200: -3, 4000: -10, 9000: -20}), rng) * np.clip(1 + .3 * slow(n, rng, .7, 4), .2, 2) * .55


@loop(56, SR, False)
def skateboard():
    """Urethane wheels on sidewalk slabs: hollow deck roar, two-truck clack at each joint."""
    rng = R("skate"); D = 3.6; n = N(D); y = noise(n, pts({70: -6, 160: 0, 330: -2, 800: -1, 1500: -4, 3000: -11, 7000: -20, 12000: -32}), rng) * np.clip(1 + .15 * slow(n, rng, 4, 30), .3, 2); y = y + fftfilt(y, res([(175, 8, 1), (430, 10, .8), (890, 9, .6)])) * .7
    for k in range(9):
        for a, g in ((0, 1), (.088, .8)): add(y, mix(.12, (0, modal(.12, [(170, .06, 1.2), (455, .045, 1.2), (960, .03, .9), (2300, .015, .6)], rng, .0003), 1), (0, fade(nshot(.006, bp(4200, .6), rng), .0002, .004), .5)), (k * D / 9 + a + rng.normal(0, .004)) * SR, g * 3.2 * rng.uniform(.75, 1.1))
    return y


@loop(48, SR, False)
def freewheel():
    """Bicycle hub coasting: pawl clicks, 18 per wheel turn, amplitude varying round the ratchet."""
    rng = R("free"); D = 2.0; n = N(D); K = 54; y = np.zeros(n); ir = [mix(.02, (0, modal(.02, [(2650 * r, .007, 1), (4300 * r, .005, .9), (6900 * r, .003, .6), (1200 * r, .005, .3)], rng, .0001), 1), (.0028, modal(.015, [(3100 * r, .005, .6), (5200 * r, .003, .4)], rng, .0001), .5)) for r in (1, 1.03, .97)]
    for k in range(K): add(y, ir[k % 3], (k / K * D + rng.normal(0, .0006)) * SR, 1 + .3 * np.cos(TAU * k / 18) + rng.normal(0, .08))
    return y + noise(n, bp(5000, .7), rng) * .008


@loop(56, SR, False)
def bike_roll():
    rng = R("bikeroll"); n = N(4); return noise(n, pts({80: -9, 200: -3, 500: 0, 1200: -3, 3000: -8, 7000: -16, 12000: -26}), rng) * np.clip(1 + .2 * slow(n, rng, 3, 25), .2, 2)


@loop(64, SR, False)
def skid():
    """Tyre squeal at the limit of grip: unstable tread-block tone near 900 Hz with harmonics."""
    rng = R("skid"); D = 3; n = N(D); y = noise(n, pts({300: -12, 900: 0, 2500: -4, 7000: -14}), rng) * .35
    for f, a in ((870, 1), (905, .7), (1130, .4)):
        w = slow(n, rng, .7, 14); w = np.cumsum(w - w.mean()) / SR * TAU * 16; y += a * sum(q * np.sin(TAU * k * snap(f, D) * T(n) + k * w) for k, q in enumerate((1, .5, .35, .2, .1), 1)) * np.clip(1 + .35 * slow(n, rng, 2, 25), 0, 2)
    return y


def horn_wave(D, notes, H, rng, jit=0.0):
    n = N(D); t = T(n); y = np.zeros(n)
    for f0 in notes:
        f0 = snap(f0, D); ph = rng.uniform(0, 6)
        for k in range(1, int(9000 / f0) + 1): y += H(np.array(k * f0)) * np.sin(TAU * k * f0 * t + k * ph + .4 * k * k)
    return y / y.std()


DISC = pts({250: -9, 420: -6, 900: -5, 1800: 0, 2600: 1, 3600: -4, 5500: -13, 9000: -26})
@loop(56, SR, False)
def horn_sedan(): return horn_wave(1.0, (420, 500), DISC, R("h1"))
@loop(56, SR, False)
def horn_small(): return horn_wave(1.0, (446,), pts({400: -4, 900: -3, 2200: 0, 3400: 1, 5000: -7, 9000: -22}), R("h2"))
@loop(56, SR, False)
def horn_suv(): return horn_wave(1.0, (349, 440), DISC, R("h3"))
@loop(56, SR, False)
def horn_truck():
    y = horn_wave(1.0, (185, 233, 294), pts({150: -6, 300: 0, 700: 0, 1500: -4, 3000: -12, 7000: -28}), R("h4")); return y + noise(len(y), bp(1500, .7), R("h5")) * .05


HORNSPK = pts({350: -20, 600: -6, 900: 0, 1600: 0, 2600: -1, 3600: -5, 5000: -14, 8000: -28})
def siren(D, f, rng):
    n = N(D); f = np.asarray(f); c = f.sum() / SR; f = f * np.round(c) / c; p = TAU * np.cumsum(f) / SR; y = np.zeros(n)
    for k in range(1, 9): y += np.sin(k * p) * (1.0 if k % 2 else .45) / k ** .8 * HORNSPK(k * f)
    return y


@loop(64, SR, False)
def siren_wail():
    """Electronic wail, 725 to 1600 Hz, 12 cycles a minute."""
    D = 5.0; u = T(N(D)) / D; s = np.where(u < .42, (1 - np.cos(np.pi * u / .42)) / 2, (1 + np.cos(np.pi * (u - .42) / .58)) / 2) ** .85; return siren(D, 725 * (1600 / 725) ** s, R("w"))
@loop(56, SR, False)
def siren_yelp():
    D = 2.0; u = (T(N(D)) * 3) % 1; s = np.where(u < .55, u / .55, (1 - u) / .45); return siren(D, 725 * (1600 / 725) ** sm(np.tile(s, 3), 6)[N(D):2 * N(D)], R("y"))
@loop(56, SR, False)
def siren_q():
    """Mechanical coaster siren of a fire pumper: slow wind-up, long coast down; ten-port rotor growl."""
    D = 11.0; n = N(D); t = T(n); s = np.where(t < 4.2, 1 - np.exp(-t / 1.25), (1 - np.exp(-4.2 / 1.25)) * np.exp(-(t - 4.2) / 5.2)); s = s / s.max(); s0 = s[-1]; s = np.where(t < .25, s0 + (s - s0) * np.clip(t / .25, 0, 1), s); s = np.maximum(s, s0 * .98); f = 260 + 800 * sm(np.tile(s, 3), 20)[n:2 * n]
    f *= np.round(f.sum() / SR) / (f.sum() / SR); p = TAU * np.cumsum(f) / SR; rng = R("q"); H = pts({250: -9, 500: -2, 900: 0, 2000: -2, 4000: -8, 8000: -20}); return sum(np.sin(k * p) / k ** .75 * H(k * f) for k in range(1, 12)) * (.35 + .65 * (f / f.max()) ** 1.5) + noise(n, bp(1100, .7), rng) * .05


@loop(48, SR, False)
def go_bell():
    """GO locomotive bell, about 100 strokes a minute."""
    D = 2.4; y = np.zeros(N(D)); [add(y, bell(1050, 2.6, R("gob"), bright=.9, q=.8)[:N(4)], k * .6 * SR, 1) for k in range(4)]; return y


@loop(64, 32000, False)
def buckets():
    """Yonge-Dundas bucket drummer: 16 beats... x4 at 116 bpm on upturned pails (deep pail, small pail, rim, kick against the pavement)."""
    rng = R("buckets"); B = 60 / 116; bars = 8; D = bars * 4 * B; n = N(D); y = np.zeros(n)
    def hit(kind, v):
        r = rng.normal(1, .008); st = fade(nshot(.004, bp(3800, .6), rng), .0001, .003)
        if kind == "K": m = [(74, .20, 1.6), (152, .12, .8), (236, .08, .5), (410, .05, .25)]; c = .25
        elif kind == "D": m = [(128, .14, .9), (231, .12, 1.1), (356, .09, .9), (497, .07, .6), (742, .05, .4), (1180, .03, .3)]; c = .6
        elif kind == "S": m = [(214, .09, .7), (393, .09, 1.1), (588, .07, 1), (866, .06, .7), (1390, .04, .5), (2250, .025, .35)]; c = .9
        else: m = [(690, .04, .7), (1540, .035, 1), (2480, .03, .8), (3900, .02, .5)]; c = 1.3
        x = modal(.3, [(f * r, d, a) for f, d, a in m], rng, .0003); x[:len(st)] += st * c; return x * v
    pat = ["K..S..KDS..RK.S.", "K.DS..KDS.RRK.SS", "K..S.KKDS..RKDSD", "KDSDKDSDSSDDSRSR"]
    acc = [1, .45, .65, .5, .95, .45, .7, .5, 1, .45, .65, .55, .9, .5, .7, .6]
    for bar in range(bars):
        p = pat[[0, 1, 0, 2, 0, 1, 2, 3][bar]]
        for i, c in enumerate(p):
            t0 = (bar * 4 + i / 4 + (.022 if i % 2 else 0)) * B + rng.normal(0, .004); add(y, hit(c, acc[i] * rng.uniform(.85, 1.1)) if c != "." else hit("D", .10 * rng.uniform(.5, 1.2)), t0 * SR)
            if bar in (3, 7) and i >= 12: add(y, hit("S", .5 + .1 * (i - 12)), (t0 + B / 8) * SR)
    return y


# ================================================================= ONE-SHOTS
def bell(nominal, dur, rng, bright=1.0, q=1.0, strike=.5):
    """English-tuned bell from its nominal (Hz): hum, prime, tierce, quint, nominal ... each a slightly split doublet."""
    M = [(.25, 1.0, .35), (.5, .52, .8), (.6, .5, .85), (.75, .22, .25), (1, .27, 1.0), (1.25, .13, .18), (1.33, .12, .22), (1.5, .16, .5), (2.0, .10, .45), (2.62, .06, .33), (3.31, .045, .24), (4.05, .035, .16), (4.8, .025, .1)]; L = 26 * (600 / nominal) ** .85 * q; m = []
    for r, d, a in M:
        a = a * (bright if r > 1 else 1); f = nominal * r; sp = 1 + rng.uniform(.0004, .0014); m += [(f, L * d, a * .6), (f * sp, L * d, a * .4)]
    y = modal(dur, m, rng, .0012); c = N(.02); y[:c] += nshot(.02, bp(nominal * 3, .7), rng) * np.exp(-np.arange(c) / (SR * .003)) * strike; return fade(y, .0005, min(dur * .35, 2.5))


@shot("bells")
def bell_cityhall(rng, i): return bell(456, 9.0, rng, .8)                 # 5,443 kg hour bell, scaled from the Great Bell at Westminster
@shot("bells")
def bell_ring(rng, i): return bell(581 * 1.4983, 4.2, rng, 1.0, .9)        # St James: ring of 12, tenor nominal 581 Hz; pitched per bell at run time
@shot("bells")
def bell_quarter(rng, i): return bell(870, 4.5, rng, .9)


def gong(rng, dur, r=1.0): return fade(modal(dur, [(735 * r, 1.5, .8), (737.4 * r, 1.4, .5), (1642 * r, 1.0, .9), (1648 * r, 1.0, .5), (2795 * r, .7, .7), (4120 * r, .45, .5), (5630 * r, .3, .32), (7350 * r, .2, .2)], rng, .0003) + mix(dur, (0, fade(nshot(.005, bp(5000, .6), rng), .0001, .004), .5)), .0003, .3)
@shot("transit", 2)
def gong_double(rng, i):
    """Streetcar gong: ding-ding."""
    g = gong(rng, 1.7); return mix(2.0, (0, g, 1), (.235 + .03 * i, g, .92))
@shot("transit")
def gong_single(rng, i): return gong(rng, 1.7)


def beep(f, d, H=(1, .12, .06, .03), a=.006, r=.04): n = N(d); return glide(np.full(n, float(f)), np.minimum(1, np.minimum(T(n) / a, (d - T(n)) / r)), H)
def chime_note(f, d): t = T(N(d)); return fade((np.sin(TAU * f * t) + .28 * np.sin(TAU * 2 * f * t) * np.exp(-t / .25) + .14 * np.sin(TAU * 3 * f * t) * np.exp(-t / .15) + .05 * np.sin(TAU * 5 * f * t) * np.exp(-t / .06)) * np.exp(-t / .55), .004, .08)
@shot("transit")
def subway_chime(rng, i):
    """Doors closing: descending major arpeggio, three even notes."""
    return mix(1.75, (0, chime_note(784, .62), 1), (.36, chime_note(659.3, .62), 1), (.72, chime_note(523.3, 1.0), 1))
@shot("transit")
def tram_chime(rng, i): return mix(1.1, *[(k * .3, chime_note(1046, .28), 1) for k in range(3)])
@shot("transit")
def bus_chime(rng, i): return mix(.8, (0, beep(980, .16), 1), (.24, beep(980, .16), 1))
@shot("transit")
def go_chime(rng, i): return mix(1.9, (0, chime_note(659.3, .7), 1), (.42, chime_note(830.6, 1.4), 1))


K5LA = (311.1, 370.0, 415.3, 493.9, 622.3)
def airhorn(rng, dur, notes, H, swell=.09, droop=.06):
    n = N(dur); t = T(n); y = np.zeros(n)
    for f in notes:
        o = rng.uniform(0, .035); u = np.clip(t - o, 0, None); a = (1 - np.exp(-u / swell)) * np.clip((dur - .32 - t) / .18 + 1, 0, 1); a = sm(a, 6); fr = f * (1 - .035 * np.exp(-u / .06) - droop * np.clip((t - dur + .32) / .32, 0, 1) ** 1.5) * (1 + .0012 * np.sin(TAU * 6 * t + f)); p = TAU * np.cumsum(fr) / SR
        for k in range(1, int(7500 / f)): y += H(np.array(k * f)) * a ** (1 + .06 * k) * np.sin(k * p + .5 * k * k)
        y += noise(n, bp(f * 4, .6), rng) * a * .02
    return fade(y, .001, .05)


@shot("transit", 2)
def go_horn(rng, i): return airhorn(rng, (2.9, .95)[i], K5LA, pts({250: -5, 500: -1, 900: 0, 1500: 0, 2500: -4, 4000: -12, 7000: -26}))
@shot("city")
def ferry_horn(rng, i): return airhorn(rng, 4.2, (147, 185.5, 220.6), pts({120: -2, 250: 0, 500: -3, 1000: -9, 2000: -18, 4500: -34}), .28, .05)


def hiss(rng, dur, f0, f1, dec, att=.006):
    n = N(dur); t = T(n); u = t / dur; a, b = noise(n, bp(f0, .55, 1.5), rng), noise(n, bp(f1, .55, 1.5), rng); return (a * (1 - u) + b * u) * (1 - np.exp(-t / att)) * np.exp(-t / dec)
@shot("transit", 3)
def air_brake(rng, i):
    d = (.75, .5, 1.1)[i]; x = hiss(rng, d, 5200, 2600, d * .27); x = mix(d + .25, (0, x, 1)); return fade(x + mix(d + .25, (d * .62, hiss(rng, .22, 6500, 5000, .05), .55), (0, modal(.2, [(92, .1, .5), (210, .06, .3)], rng, .003), .8)), .001, .06)
@shot("transit", 2)
def bus_door(rng, i): return fade(mix(1.5, (0, hiss(rng, .9, 3800, 2300, .3, .03), .8), (.55, modal(.4, [(64, .16, 1.4), (150, .1, 1), (390, .06, .6), (1100, .03, .3)], rng, .002), 1.1 + .2 * i), (.62, hiss(rng, .3, 5500, 5000, .07), .5)), .003, .1)
@shot("transit", 2)
def tram_door(rng, i):
    n = N(1.6); t = T(n); f = 240 + 190 * np.clip(t / .3, 0, 1) - 120 * np.clip((t - 1.1) / .3, 0, 1); w = glide(f, np.clip(t / .1, 0, 1) * np.clip((1.45 - t) / .12, 0, 1) * .3, (1, .6, .5, .3, .2, .1)); w += noise(n, bp(1600, .7), rng) * .12 * np.sin(np.pi * np.clip(t / 1.45, 0, 1)); return fade(mix(1.6, (0, w, 1), (1.36, modal(.22, [(82, .12, 1), (205, .08, .7), (560, .04, .4)], rng, .002), .9)), .003, .05)
@shot("transit", 3)
def track_clunk(rng, i):
    """Streetcar trucks over a diamond or switch: ka-CHUNK ka-chunk."""
    def c(r): return mix(.5, (0, modal(.5, [(52 * r, .26, .6), (97 * r, .2, 1.1), (236 * r, .13, 1.3), (520 * r, .09, 1.2), (1130 * r, .07, .9), (2340 * r, .05, .6)], rng, .0006), 1), (0, fade(nshot(.012, bp(2200, .5), rng), .0002, .008), .5))
    return fade(mix(1.25, (0, c(1), .9), (.105, c(1.04), 1), (.52, c(.97), .7), (.625, c(1.02), .75)), .0005, .1)


@shot("signals")
def aps_cuckoo(rng, i):
    """Accessible signal, north-south walk."""
    a = glide(np.full(N(.13), 1250.), np.hanning(N(.13)) ** .35, (1, .10, .04)); b = glide(np.full(N(.21), 1000.), np.hanning(N(.21)) ** .35, (1, .10, .04)); return mix(.55, (0, a, 1), (.21, b, 1))
@shot("signals")
def aps_chirp(rng, i):
    """Accessible signal, east-west walk: a fast falling peep."""
    n = N(.19); u = np.linspace(0, 1, n); return fade(glide(2700 - 900 * u ** .8, np.minimum(1, np.minimum(u / .04, (1 - u) / .15)), (1, .12, .05)), .001, .01)
@shot("signals")
def aps_locator(rng, i): return beep(880, .07, (1, .3, .2, .1), .003, .02)


# -- birds: whistles are glides [(t, Hz)], amplitude [(t, a)]
def wh(p, a=None, harm=(1, .05, .015), trem=(0, 0), fm=(0, 0)):
    d = p[-1][0]; f = np.exp(env(d, [(t, np.log(v)) for t, v in p])); f = sm(np.pad(f, 400, mode="edge"), 1.5)[400:-400]; t = T(len(f)); f = f * (1 + fm[1] * np.sin(TAU * fm[0] * t)); A = env(d, a) if a else np.sin(np.pi * np.clip(t / d, 0, 1)) ** .55; A = A[:len(f)] * (1 - trem[1] * (.5 + .5 * np.sin(TAU * trem[0] * t))); return fade(glide(f, A, harm), .002, .004)


@shot("birds", 4)
def robin(rng, i):
    """American robin: cheerily, cheer-up ... rolling two- and three-note whistles, 2 to 3.4 kHz."""
    items, t = [], 0
    for ph in range(rng.integers(4, 6)):
        for s in range(rng.integers(2, 4)):
            b = rng.uniform(2050, 3100); d = rng.uniform(.13, .22); k = rng.choice([1, -1]); w = rng.uniform(.12, .3); m = b * (1 + k * w); items.append((t, wh([(0, b), (d * .45, m), (d, b * (1 + k * w * rng.uniform(-.4, .3)))], fm=(rng.uniform(22, 34), .012)), rng.uniform(.7, 1))); t += d + rng.uniform(.015, .04)
        t += rng.uniform(.28, .5)
    return mix(t + .1, *items)
@shot("birds", 2)
def cardinal(rng, i):
    """Northern cardinal: loud down-slurs, then fast 'birdie birdie'."""
    it, t = [], 0
    for k in range(3 if i else 4): it.append((t, wh([(0, 4300), (.10, 3300), (.30, 2150), (.42, 1900)], [(0, 0), (.05, .7), (.25, 1), (.40, .6), (.42, 0)]), 1)); t += .52
    for k in range(6 - i): it.append((t, wh([(0, 1900), (.05, 2300), (.13, 3500), (.16, 3300)], [(0, 0), (.03, 1), (.12, .9), (.16, 0)]), .9)); t += .205
    return mix(t + .1, *it)
@shot("birds", 3)
def chickadee(rng, i):
    if i < 2: r = (1, .94)[i]; return mix(1.2, (0, wh([(0, 4150 * r), (.12, 4050 * r), (.42, 3950 * r)], [(0, 0), (.06, 1), (.38, .9), (.42, 0)]), 1), (.52, wh([(0, 3450 * r), (.17, 3430 * r), (.185, 3420 * r), (.42, 3400 * r)], [(0, 0), (.05, .9), (.17, .9), (.19, .35), (.21, .9), (.38, .8), (.42, 0)]), .95))
    it = [(0, wh([(0, 6800), (.045, 5200)]), .5), (.06, wh([(0, 7600), (.04, 6000)]), .5), (.12, wh([(0, 6400), (.05, 3900)]), .6)]; t = .22     # chick-a-dee-dee-dee
    for k in range(4): n = N(.15); q = glide(np.full(n, 430.) * (1.02 - .06 * np.linspace(0, 1, n)), np.sin(np.pi * np.linspace(0, 1, n)) ** .5, [0, 0, 0, .1, .2, .5, .8, 1, 1, .7, .4, .2, .1]); it.append((t, q, .28)); t += .19
    return mix(t + .1, *it)
@shot("birds", 5)
def sparrow(rng, i):
    """House sparrows on a ledge: cheep, chirrup."""
    it, t = [], 0
    for k in range(rng.integers(2, 6)): b = rng.uniform(2900, 3900); d = rng.uniform(.07, .13); it.append((t, wh([(0, b * .8), (d * .25, b * 1.45), (d * .55, b), (d * .75, b * 1.18), (d, b * .72)], harm=(1, .3, .1), fm=(rng.uniform(90, 160), .02)), rng.uniform(.4, 1))); t += d + rng.uniform(.1, .42)
    return mix(t + .05, *it)
@shot("birds", 2)
def bluejay(rng, i):
    """Blue jay: jaay! jaay!"""
    it, t = [], 0
    for k in range(3 - i): n = N(.36); u = np.linspace(0, 1, n); f = 1050 + 130 * np.sin(np.pi * u ** .6) - 210 * u; a = np.minimum(1, u / .06) * (1 - u) ** .4 * (1 - .3 * (.5 + .5 * np.sin(TAU * 78 * u * .36))); it.append((t, glide(f, a, [.12, .6, 1, .9, .6, .3, .2, .1]) + noise(n, bp(3000, 2), rng) * a * .3, 1)); t += .47
    return mix(t, *it)
@shot("birds", 2)
def crow(rng, i):
    it, t = [], 0
    for k in range(3 + i):
        n = N(.30); u = np.linspace(0, 1, n); f = 520 + 90 * np.sin(np.pi * u) - 60 * u + 14 * nd.gaussian_filter1d(rng.standard_normal(n), 60) * 8; a = np.minimum(1, u / .07) * np.clip((1 - u) / .35, 0, 1) ** .7; s = glide(f, a, [.4, .8, 1, .9, .7, .6, .4, .3, .2, .12, .08]) * (1 - .35 * (.5 + .5 * np.sin(TAU * 95 * u * .3))); s = fftfilt(s, lambda f: .25 + abs(res([(1250, 3, 1), (1900, 4, .8)])(f))); it.append((t, s + noise(n, bp(1500, 1.2), rng) * a * .45, 1)); t += .30 + rng.uniform(.22, .32)
    return mix(t, *it)
@shot("birds", 6)
def gull(rng, i):
    """Ring-billed gull: 0-2 single kree-ow, 3-4 laughing series, 5 short kek-kek."""
    def call(b, d, g=1):
        n = N(d); u = np.linspace(0, 1, n); f = b * np.interp(u, [0, .12, .3, 1], [.72, 1.12, 1.0, .74]) * (1 + .012 * np.sin(TAU * 30 * u * d)); a = np.minimum(1, u / .05) * np.clip((1 - u) / .3, 0, 1) ** .8 * (1 - .28 * (.5 + .5 * np.sin(TAU * 62 * u * d + rng.uniform(0, 6)))); y = glide(f, a, [.45, 1, .85, .6, .32, .2, .1, .05]); return (fftfilt(y, lambda f: .35 + abs(res([(2300, 2.2, 1), (3500, 4, .5)])(f))) + noise(n, bp(3000, 1.2), rng) * a * .10) * g
    if i < 3: return call(rng.uniform(1000, 1220), rng.uniform(.42, .7))
    if i < 5: it, t = [(0, call(1080, .62), 1)], .68; [it.append((t + k * .235, call(1010 - 18 * k, .19), 1 - .07 * k)) for k in range(6)]; return mix(2.3, *it)
    return mix(.9, *[(k * .19, call(890 + 30 * (k % 2), .11), .9) for k in range(4)])
@shot("birds", 2)
def goose(rng, i):
    it, t = [], 0
    for k in range(3 + i):
        n = N(.34); u = np.linspace(0, 1, n); f = np.where(u < .33, 340 + 40 * u, 560 - 90 * (u - .33)); f = sm(np.pad(f, 500, mode="edge"), 5)[500:-500]; a = np.minimum(1, u / .06) * np.clip((1 - u) / .2, 0, 1) * np.where(u < .33, .6, 1); y = glide(f, a, [.5, 1, .95, .8, .5, .35, .2, .15, .1]); it.append((t, fftfilt(y, lambda f: .3 + abs(res([(1150, 3, 1), (2300, 4, .5)])(f))) + noise(n, bp(1400, 1), rng) * a * .15, rng.uniform(.6, 1))); t += .34 + rng.uniform(.1, .5)
    return mix(t, *it)
@shot("birds", 2)
def redwing(rng, i):
    n = N(.55); t = T(n); tr = glide(3500 + 350 * np.sin(TAU * 42 * t), np.minimum(1, t / .03) * np.clip((.55 - t) / .15, 0, 1) * (.6 + .4 * np.sin(TAU * 42 * t)), (1, .5, .25, .1)); return mix(1.15, (0, wh([(0, 1700), (.09, 1500)], harm=(1, .3)), .6), (.12, wh([(0, 2200), (.12, 2900)], harm=(1, .3)), .8), (.28, tr, 1))
@shot("birds", 2)
def starling(rng, i):
    it, t = [], 0
    for k in range(9):
        if rng.random() < .45: it.append((t, wh([(0, rng.uniform(4500, 7000)), (.3, rng.uniform(1800, 3000))], fm=(rng.uniform(8, 60), .02)), .7)); t += .34
        else: [it.append((t + j * .033, fade(nshot(.012, bp(rng.uniform(2500, 5000), 3), rng)), .2)) for j in range(rng.integers(3, 9))]; t += .3
    return mix(t + .1, *it)
@shot("birds")
def pigeon(rng, i):
    it, t = [], 0
    for d, f, g in ((.18, 330, .6), (.55, 420, 1), (.32, 360, .8), (.6, 410, 1), (.32, 350, .7)): n = N(d); u = np.linspace(0, 1, n); it.append((t, glide(f * (1 + .10 * np.sin(np.pi * u)), np.sin(np.pi * u) ** .6 * (1 - .45 * (.5 + .5 * np.sin(TAU * 27 * u * d))), (1, .25, .06)), g)); t += d + .07
    return mix(t, *it)
@shot("birds", 2)
def nighthawk(rng, i):
    """Common nighthawk over downtown roofs on summer nights: buzzy peent."""
    n = N(.27); u = np.linspace(0, 1, n); a = np.sin(np.pi * u) ** .5 * (.25 + .75 * np.clip(np.sin(TAU * 118 * u * .27), 0, 1)); y = noise(n, bp(4300, 3.0), rng) * a + glide(3900 + 500 * np.sin(np.pi * u), a, (1, .4)) * .8; return fade(y, .004, .02)
@shot("insects", 2)
def cicada(rng, i):
    """Dog-day cicada: a buzz that swells for eight seconds, holds and dies."""
    D = 9.5; n = N(D); t = T(n); a = env(D, [(0, 0), (1.5, .12), (4.5, .6), (6, 1), (7.8, .9), (8.6, .35), (D, 0)]); r = 205 + 8 * i; tim = np.clip(np.sin(TAU * r * t), 0, 1) ** 2; c = 7200 + 250 * i; y = noise(n, bp(c, 5), rng) * (.25 + tim) + .8 * tim * np.sin(TAU * c * t) + .35 * tim * np.sin(TAU * c * 1.13 * t); y *= 1 + .25 * np.sin(TAU * 14 * t) * env(D, [(0, 1), (4, .3), (6, .1), (D, 1)]); return y * a


# -- footsteps
def step(rng, heel, toe, scuff, gap=.105, dur=.34):
    """heel / toe = (modes, click level, click Hz); scuff = (level, Hz, len)."""
    g = gap * rng.uniform(.85, 1.15)
    def imp(m, c, f): r = rng.uniform(.92, 1.08); return mix(.24, (0, modal(.24, [(a * r, d, b * rng.uniform(.75, 1.25)) for a, d, b in m], rng, .0012), 1), (0, fade(nshot(.016, bp(f * rng.uniform(.8, 1.25), .5), rng) * np.exp(-np.arange(N(.016)) / (SR * .0032)), .0003, .006), c))
    s = nshot(scuff[2], bp(scuff[1] * rng.uniform(.85, 1.2), .5), rng) * np.hanning(N(scuff[2])) ** 1.2; return fade(mix(dur, (0, imp(*heel), 1), (g, imp(*toe), rng.uniform(.4, .7)), (g * .5, s, scuff[0] * rng.uniform(.6, 1.3))), .0005, .04)


HARD = [(74, .07, 1.0), (148, .05, .7), (310, .03, .35)]
@shot("steps", 6)
def step_concrete(rng, i): return step(rng, (HARD, .95, 2400), (HARD, .6, 3100), (.16, 4200, .10))
@shot("steps", 5)
def step_wet(rng, i):
    y = step(rng, (HARD, .7, 2300), (HARD, .5, 3000), (.42, 5200, .16), dur=.42); return y + mix(.42, *[(abs(rng.normal(.09, .07)), bubble(rng, np.exp(rng.normal(7.3, .4)), .016, 1), rng.uniform(.05, .28)) for _ in range(16)])
@shot("steps", 5)
def step_grass(rng, i):
    y = step(rng, ([(58, .06, 1.0), (105, .04, .5)], .10, 1200), ([(62, .05, .8)], .08, 1500), (.22, 3400, .17), .12, .38); m = 90; return y + mix(.38, *[(abs(rng.normal(.10, .06)), fade(nshot(.004, bp(rng.uniform(2500, 8000), 1), rng), .0003, .002), rng.exponential(.07)) for _ in range(m)])
@shot("steps", 5)
def step_gravel(rng, i): return fade(mix(.42, (0, modal(.2, [(80, .06, 1), (160, .04, .5)], rng, .002), .5), *[(max(0, rng.choice([rng.normal(.03, .02), rng.normal(.15, .04)])), modal(.03, [(rng.uniform(1300, 4200), .008, 1), (rng.uniform(4200, 8500), .005, .7)], rng, .0001), rng.exponential(.22)) for _ in range(130)]), .0005, .05)
@shot("steps", 5)
def step_snow(rng, i):
    """Packed snow: a dense run of micro-fractures that tightens in pitch as it compacts."""
    it = []
    for t0, L, g in ((0, .13, 1), (.15, .15, .8)):
        k = 230; u = np.sort(rng.beta(1.6, 1.8, k)); [it.append((t0 + a * L, fade(nshot(.0035, bp(900 + 2300 * a * rng.uniform(.6, 1.6), 1.6), rng), .0003, .002), g * rng.exponential(.3) * np.sin(np.pi * np.clip(a, .02, .98)))) for a in u]
    return fade(mix(.42, (0, modal(.2, [(66, .07, 1), (120, .05, .5)], rng, .006), .45), *it), .001, .06)
@shot("steps", 5)
def step_wood(rng, i): return step(rng, ([(92, .12, 1.3), (187, .10, 1), (318, .07, .7), (540, .04, .4)], .35, 1500), ([(98, .1, 1), (205, .08, .8), (350, .05, .5)], .25, 1900), (.07, 3000, .1), dur=.4)
@shot("steps", 4)
def step_metal(rng, i): return step(rng, ([(118, .15, .8), (412, .25, .7), (873, .22, .6), (1510, .18, .45), (2620, .12, .3)], .5, 3200), ([(131, .12, .6), (446, .2, .5), (930, .18, .5), (1720, .14, .35)], .4, 3600), (.08, 5000, .08), dur=.5)
@shot("steps", 4)
def step_sand(rng, i):
    n = N(.36); t = T(n); y = noise(n, pts({200: -10, 700: -2, 1800: 0, 5000: -5, 11000: -16}), rng) * (np.exp(-((t - .06) / .035) ** 2) + .8 * np.exp(-((t - .20) / .055) ** 2)) * np.clip(1 + .5 * nd.gaussian_filter1d(rng.standard_normal(n), 30) * 10, 0, 3); return fade(y * .6 + mix(.36, (0, modal(.2, [(58, .07, 1)], rng, .006), .7)), .003, .06)
@shot("steps", 2)
def land(rng, i): return fade(mix(.6, (0, modal(.5, [(48, .16, 1.6), (86, .11, 1.1), (165, .07, .6)], rng, .002), 1.2), (0, fade(nshot(.03, bp(1700, .5), rng) * np.exp(-np.arange(N(.03)) / 250), .0005, .01), .9), (.04, nshot(.22, bp(1300, .5), rng) * np.hanning(N(.22)) ** 1.5, .22)), .0005, .1)
@shot("steps", 2)
def jump(rng, i): return fade(mix(.32, (0, nshot(.2, bp(2100, .5), rng) * np.hanning(N(.2)), .3), (.02, modal(.2, [(70, .06, .8), (140, .04, .5)], rng, .003), .6)), .002, .05)
@shot("steps", 2)
def splash(rng, i): return fade(mix(.9, (0, hiss(rng, .6, 2500, 4500, .12, .008), .9), *[(abs(rng.normal(.16, .15)), bubble(rng, np.exp(rng.normal(6.8, .5)), .03, 1), rng.uniform(.05, .4)) for _ in range(45)]), .002, .1)


# -- street furniture and other one-shots
@shot("city", 3)
def halyard(rng, i): return fade(mix(2.2, *[(abs(t + rng.normal(0, .03)), modal(.9, [(1720 * r, .5, .8), (2890 * r, .35, .7), (4630 * r, .25, .5), (6900 * r, .15, .3)], rng, .0003), rng.uniform(.3, 1)) for t, r in zip(np.cumsum(rng.uniform(.12, .55, 5)) - .12, rng.choice([1, 1.004, .87], 5))]), .0005, .3)
@shot("city", 2)
def manhole(rng, i): return fade(mix(.8, (0, modal(.7, [(98, .25, 1.3), (207, .3, 1), (436, .28, .8), (781, .2, .5), (1260, .14, .3)], rng, .0008), 1), (.13, modal(.6, [(98, .25, 1.3), (211, .3, 1), (441, .28, .8), (792, .2, .5)], rng, .0008), .8)), .0005, .15)
@shot("city", 3)
def dog(rng, i):
    it, t = [], 0; b = (430, 620, 300)[i]
    for k in range(rng.integers(2, 5)):
        n = N(.15); u = np.linspace(0, 1, n); f = b * np.interp(u, [0, .25, 1], [.8, 1.25, .7]); a = np.minimum(1, u / .06) * (1 - u) ** .8; y = glide(f, a, [.8, 1, .9, .7, .5, .35, .2, .12, .06]); it.append((t, fftfilt(y, lambda f: .3 + abs(res([(900 * b / 430, 3, 1), (1900, 4, .6)])(f))) + noise(n, bp(1500, .8), rng) * a * .4, rng.uniform(.7, 1))); t += .15 + rng.uniform(.12, .4)
    return mix(t, *it)
@shot("city")
def raccoon(rng, i):
    """A green bin tips over at 2 a.m.; somebody chitters about it."""
    it = [(0, modal(.6, [(88, .2, 1.5), (176, .15, 1), (340, .1, .8), (610, .07, .5)], rng, .001), 1), (.28, modal(.5, [(93, .2, 1.2), (190, .15, 1), (365, .1, .7)], rng, .001), .7), (.33, hiss(rng, .3, 1800, 900, .1), .3)]
    for k in range(13): n = N(.055); u = np.linspace(0, 1, n); it.append((1.15 + k * .083 + rng.normal(0, .006), glide(760 + 240 * np.sin(np.pi * u) + rng.normal(0, 40), np.sin(np.pi * u), [.6, 1, .8, .5, .3, .2, .1]) + noise(n, bp(2200, 1), rng) * .3 * np.sin(np.pi * u), .32))
    return fade(mix(2.5, *it), .0005, .1)
@shot("city", 2)
def car_door(rng, i): return fade(mix(.5, (0, modal(.4, [(62, .12, 1.5), (118, .09, 1.1), (243, .06, .7), (520, .04, .4)], rng, .001), 1), (.018, fade(nshot(.02, bp(1500, .5), rng) * np.exp(-np.arange(N(.02)) / 200)), .7)), .0005, .1)
@shot("city")
def engine_start(rng, i):
    n = N(1.05); t = T(n); c = glide(np.full(n, 92.) * (1 + .13 * np.sin(TAU * 8.6 * t)), np.clip(t / .03, 0, 1) * np.clip((.78 - t) / .06, 0, 1), [.6, .8, 1, .7, .6, .5, .5, .4, .3, .3, .2, .2]) * (.6 + .4 * np.sin(TAU * 8.6 * t)); e = fftfilt(noise(n, lp(300), rng) * 0 + glide(27 + 30 * np.exp(-((t - .95) / .2) ** 2), np.clip((t - .7) / .12, 0, 1), [1] * 14), car_exh(80)); return fade(c / 3 + e / max(e.std(), 1e-9) * .5 + noise(n, bp(1800, .7), rng) * .12 * (t < .78), .003, .15)
@shot("city", 2)
def skate_pop(rng, i): return fade(mix(.7, (0, modal(.2, [(310, .05, 1), (880, .035, 1), (2100, .02, .8)], rng, .0002), 1), (.36, modal(.25, [(150, .08, 1.3), (420, .05, 1), (1050, .03, .6)], rng, .0003), 1.2), (.38, modal(.2, [(165, .07, 1), (460, .05, .8)], rng, .0003), .8)), .0003, .08)
@shot("ui")
def ui_click(rng, i): return fade(modal(.06, [(1900, .025, 1), (3300, .015, .5)], rng, .0004), .0003, .01)
@shot("ui")
def ui_open(rng, i): return mix(.4, (0, chime_note(880, .2), .6), (.07, chime_note(1318.5, .3), .6))
@shot("ui")
def shutter(rng, i): return fade(mix(.25, (0, fade(nshot(.018, bp(3600, .5), rng) * np.exp(-np.arange(N(.018)) / 160)), 1), (.075, fade(nshot(.03, bp(2600, .5), rng) * np.exp(-np.arange(N(.03)) / 260)), .8)), .0003, .03)


def thunder(name, dist, dur, seed):
    """Few-Glassner: sum N-waves from a tortuous channel at `dist` metres; each stretch arrives at r/c, dulled by its own air path."""
    rng = R(seed); n = N(dur); y = np.zeros((2, n)); K = 5200; seg = 6000 / K; d = np.zeros((K, 3)); v = np.array([0, 1.0, 0])
    for k in range(K): v = v * .90 + rng.normal(0, .42, 3) + [0, .10, 0]; v /= np.linalg.norm(v); d[k] = v
    p = np.cumsum(d * seg, 0); p[:, 1] = np.abs(p[:, 1]); p += [dist * .8, 0, dist * .6]
    for b in range(3):                          # a few branches
        s = rng.integers(K // 6, K // 2); q = p[s] + np.cumsum(d[rng.permutation(K)[:600]] * seg * [1, -.3, 1], 0); p = np.vstack([p, q]); d = np.vstack([d, d[:600]])
    r = np.linalg.norm(p, axis=1); t = (r - r.min()) / 343 + .03; a = np.abs(np.einsum("ij,ij->i", d, p) / r); a = (1 - a ** 2) ** 2 * dist / r; az = np.clip(p[:, 2] / r * 1.4 - .5, -1, 1); m = t < dur - .2; bands = np.digitize(r, dist * np.array([1.15, 1.5, 2.2, 3.2]))
    for b in range(5):
        mb = m & (bands == b)
        if not mb.any(): continue
        rr = r[mb].mean(); W = .0035 * (rr / 100) ** .25 * 2.0; u = np.arange(int(W * SR * 1.5)) / (W * SR); w = np.where(u < 1, 1 - 2 * u, 0); w = np.diff(np.r_[0, w]) * .6 + w; imp = np.zeros((2, n)); P = pan(az[mb]); i = (t[mb] * SR).astype(int)
        for c in (0, 1): np.add.at(imp[c], i, a[mb] * P[c])
        k = np.zeros(n); k[:len(w)] = w; fc = np.clip(9e5 / rr, 90, 6000); y += fftfilt(np.fft.irfft(np.fft.rfft(imp) * np.fft.rfft(k), n), lp(fc, 1))
    e = noise(N(4), pts({25: 0, 60: 0, 150: -4, 400: -12, 1200: -26}), rng, 2) * np.exp(-T(N(4)) / 1.1); L = n + N(4); w = np.fft.irfft(np.fft.rfft(y, L) * np.fft.rfft(e, L), L)[:, :n]; y = y / np.abs(y).max() + w / np.abs(w).max() * .8
    ev = np.ones(n); f = N(dur * .3); ev[-f:] = np.cos(np.linspace(0, np.pi / 2, f)) ** 2; return fade(y * ev, .004, .05)


STEREO = {  # one-shots that ship as their own stereo file
    "thunder_near": (lambda: thunder("n", 320, 9, "th3"), 72, 32000), "thunder_mid": (lambda: thunder("m", 1500, 11, "th5"), 48, 22050), "thunder_far": (lambda: thunder("f", 5200, 12, "th8"), 40, 22050),
}


# ================================================================= output
HP30 = sg.butter(2, 32, 'hp', fs=SR, output='sos')
KS = sg.tf2sos([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, .73248077421585]); KH = sg.tf2sos([1, -2, 1], [1, -1.99004745483398, .99007225036621])
def loud(x, win=None):
    """K-weighted level in dB (BS.1770 without gating); win = max over sliding windows of that many seconds."""
    x = np.atleast_2d(x); y = sg.sosfilt(np.vstack([KS, KH]), np.concatenate([x[:, -N(.5):] if win is None else np.zeros((len(x), N(.05))), x], 1))[:, -x.shape[1]:]; p = (y ** 2).mean(0)
    if win: p = nd.uniform_filter1d(np.pad(p, N(win)), N(win)); return float(10 * np.log10(p.max() + 1e-12))
    return float(10 * np.log10(p.mean() + 1e-12))


def encode(x, path, kbps, sr):
    x = np.atleast_2d(x).astype("<f4"); ch = x.shape[0]
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(SR), "-ac", str(ch), "-i", "-", "-ar", str(sr), "-c:a", "libmp3lame", "-b:a", f"{kbps}k", "-compression_level", "0", "-map_metadata", "-1", str(path)], input=x.T.tobytes(), check=True)


def cached(name, fn, force):
    p = CACHE / f"{name}.npy"
    if p.exists() and not force: return np.load(p)
    t = time.time(); y = np.asarray(fn(), np.float32); assert np.isfinite(y).all(), name; np.save(p, y); print(f"  {name:18s} {time.time() - t:5.1f}s", flush=True); return y


def main():
    CACHE.mkdir(parents=True, exist_ok=True); OUT.mkdir(parents=True, exist_ok=True); args = [a for a in sys.argv[1:] if not a.startswith("-")]
    if "--report" in sys.argv: return report(Path(args[0]))
    want = set(args); man = {"pre": PRE, "loops": {}, "sheets": {}, "shots": {}, "stereo": {}}; F = lambda n: not want or n in want; old = json.loads((OUT / "index.json").read_text()) if (OUT / "index.json").exists() else {}
    for name, (fn, o) in LOOPS.items():
        y = cached(name, fn, F(name)); y = y - y.mean(-1, keepdims=True); y = y * .80 / np.abs(y).max(); n = y.shape[-1]; k = N(PRE); z = np.concatenate([y[..., -k:], y, y[..., :k * 2]], -1)
        if F(name) or not (OUT / f"{name}.mp3").exists(): encode(z, OUT / f"{name}.mp3", o["kbps"], o["sr"])
        man["loops"][name] = [round(n / SR, 6), round(loud(y), 1)]
    sheets = {}
    for name, (fn, o) in SHOTS.items():
        for i in range(o["n"]):
            key = f"{name}_{i}"; y = cached(key, lambda: fn(R(key), i), F(name)); sheets.setdefault(o["sheet"], []).append((name, i, o["n"], y))
    for sh, items in sheets.items():
        x = [np.zeros(N(.06))]; mk = np.zeros(N(.09)); mk[:N(.004)] = np.hanning(N(.004)) * .9 * np.sin(TAU * 1000 * T(N(.004))); x.append(mk); t = .15   # marker click at 60 ms: the runtime finds it to cancel codec delay
        for name, i, n, y in items:
            y = sg.sosfilt(HP30, y); y = y * .8 / np.abs(y).max(); g = N(.07); man["shots"].setdefault(name, []).append([sh, round(t, 5), round(len(y) / SR, 4), round(loud(y, .1), 1)]); x += [y, np.zeros(g)]; t += (len(y) + g) / SR
        encode(np.concatenate(x + [np.zeros(N(.1))]), OUT / f"s_{sh}.mp3", {"bells": 72, "birds": 64, "steps": 80, "insects": 56}.get(sh, 72), SR); man["sheets"][sh] = round(t, 3)
    for name, (fn, kb, sr) in STEREO.items():
        y = cached(name, fn, F(name)); y = y * .85 / np.abs(y).max()
        if F(name) or not (OUT / f"{name}.mp3").exists(): encode(y, OUT / f"{name}.mp3", kb, sr)
        man["stereo"][name] = [round(y.shape[1] / SR, 3), round(loud(y, .4), 1)]
    (OUT / "index.json").write_text(json.dumps(man, separators=(",", ":")))
    tot = sum(f.stat().st_size for f in OUT.iterdir()); print("total %.2f MB" % (tot / 1e6), {f.stem: f.stat().st_size // 1000 for f in sorted(OUT.iterdir(), key=lambda f: -f.stat().st_size)})


def report(d):
    """Decode the shipped files and draw log-frequency spectrograms; print level, crest, centroid, seam and modulation numbers."""
    from PIL import Image, ImageDraw
    d.mkdir(parents=True, exist_ok=True); man = json.loads((OUT / "index.json").read_text()); rows = []
    def dec(f): r = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(f), "-f", "f32le", "-ar", str(SR), "-ac", "2", "-"], capture_output=True, check=True).stdout; return np.frombuffer(r, "<f4").reshape(-1, 2).T
    def img(x, w=420, h=150):
        f, t, S = sg.stft(x, SR, nperseg=2048, noverlap=2048 - max(1, (len(x) - 2048) // w if len(x) > 4096 else 32), boundary=None); S = 20 * np.log10(np.abs(S) + 1e-7); fy = np.geomspace(30, 18000, h)[::-1]; ix = np.clip(np.searchsorted(f, fy), 0, len(f) - 1); S = S[ix][:, np.linspace(0, S.shape[1] - 1, w).astype(int)]; S = np.clip((S - S.max() + 75) / 75, 0, 1); c = np.stack([np.clip(S * 2.2 - .3, 0, 1), np.clip(S * 2 - .9, 0, 1), np.clip(np.sin(S * np.pi) * .8 + (S > .95) * .5, 0, 1)], -1); return Image.fromarray((c * 255).astype(np.uint8))
    def cell(x, label):
        im = Image.new("RGB", (424, 172), (20, 20, 24)); im.paste(img(x), (2, 20)); dr = ImageDraw.Draw(im); dr.text((4, 4), label, fill=(255, 255, 255))
        for fr in (100, 1000, 10000): yy = 20 + 150 * (1 - np.log(fr / 30) / np.log(600)); dr.line((2, yy, 8, yy), fill=(255, 255, 255))
        return im
    def stats(x): P = np.abs(np.fft.rfft(x * np.hanning(len(x)))) ** 2; f = np.fft.rfftfreq(len(x), 1 / SR); c = np.cumsum(P); return [int(f[np.searchsorted(c, q * c[-1])]) for q in (.1, .5, .9)]
    cells = []
    for name, (L, cal) in man["loops"].items():
        x = dec(OUT / f"{name}.mp3"); a = N(PRE + .03); n = N(L); y = x[0]; seam = np.abs(y[a + n:a + n + 512] - y[a:a + 512]).std() / (y[a:a + n].std() + 1e-9); jump = abs(y[a] - y[a + n]) / (np.abs(np.diff(y[a:a + n])).max() + 1e-9); seg = x[:, a:a + n]; p10, p50, p90 = stats(seg.mean(0)); e = np.sqrt(nd.uniform_filter1d(seg[0] ** 2, N(.125))); ld = 20 * np.log10(e[::2000] + 1e-9)
        rows.append(f"{name:14s} L={L:6.2f} cal={cal:6.1f} crest={20 * np.log10(np.abs(seg).max() / seg.std()):5.1f} f10/50/90={p10:5d}/{p50:5d}/{p90:5d} fastRange={np.percentile(ld, 95) - np.percentile(ld, 5):5.1f}dB seamErr={seam:.3f} jump={jump:.2f} corrLR={np.corrcoef(seg)[0, 1]:.2f}"); cells.append(cell(np.concatenate([seg[0], seg[0]])[n // 2:n // 2 + n], name + "  (seam in the middle)"))
    by = {}
    for name, v in man["shots"].items():
        for i, (sh, t0, L, cal) in enumerate(v):
            if sh not in by: by[sh] = dec(OUT / f"s_{sh}.mp3")[0]
            y = by[sh][N(t0):N(t0 + L)]; p = stats(y); rows.append(f"{name}_{i:<3d} L={L:5.2f} cal={cal:6.1f} f10/50/90={p[0]:5d}/{p[1]:5d}/{p[2]:5d}")
            if i < (6 if sh in ("birds",) else 1): cells.append(cell(y if len(y) > 4096 else np.pad(y, (0, 4096)), f"{name}_{i} {L:.2f}s"))
    for name in man["stereo"]: cells.append(cell(dec(OUT / f"{name}.mp3")[0], name))
    for p in range(0, len(cells), 24):
        W = Image.new("RGB", (424 * 4, 172 * 6)); [W.paste(c, (k % 4 * 424, k // 4 * 172)) for k, c in enumerate(cells[p:p + 24])]; W.save(d / f"spec_{p // 24}.png")
    (d / "stats.txt").write_text("\n".join(rows)); print("\n".join(rows))


if __name__ == "__main__": main()
