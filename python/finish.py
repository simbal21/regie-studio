"""Last stage: look, lens, film stock (linse.py), depth. No model, seconds. Runs frame by frame.

Usage:
  finish.py <video> --look <name|file.cube> [--staerke 1] [--lauf folder] [-o target] [--korn 0.4 ...]
  finish.py --liste                       all looks
  finish.py <video> --bogen [-o target.png] all looks on one image
  finish.py --film auftrag.json           all clips of a film (called by src/film/film.js)

Depth of field, haze and motion blur need the run folder (--lauf, else the video's folder).
Result: look-<name>-<video>.mp4 next to the video. Values and meaning: skills/regie/references/looks.md
"""

import argparse
import gzip
import json
import math
import subprocess
import sys
import time
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import linse
import looks

LUMA = looks.LUMA
# name: (base value, smallest, largest). Looks override the base values of their effects.
WERTE = {
    "staerke": (1, 0, 1.5), "korn": (0.25, 0, 1.5), "halation": (0.1, 0, 1.5), "bloom": (0.05, 0, 1.5), "rand": (0.12, 0, 1), "kurve": (0, 0, 1),
    "haut": (0.6, 0, 1), "schaerfe": (0.2, 0, 1.5), "entflimmern": (1, 0, 1), "bewegung": (0, 0, 2), "unschaerfe": (0, 0, 2), "dunst": (0, 0, 1),
    "balken": (0, 0, 4), "angleich": (0.8, 0, 1), "pruefung": (1, 0, 1), "tonwert": (1, 0, 1),
}
WORTE = {"linse": ("neutral", linse.LINSEN), "material": ("digital", linse.FILME)}
MIT_STAERKE = ("korn", "halation", "bloom", "rand", "schaerfe")


class Fehler(Exception):
    pass


def einstellungen(roh):
    """{"name": ..., values} -> complete and checked."""
    name = roh.get("name") or "natuerlich"
    if name not in looks.LOOKS and not (name.endswith(".cube") and Path(name).is_file()):
        raise Fehler(f'Look "{name}" does not exist. Available: {", ".join(looks.LOOKS)}')
    e = {k: v[0] for k, v in WERTE.items()} | looks.EFFEKTE | (looks.LOOKS[name][2] if name in looks.LOOKS else {})
    for k, (grund, erlaubt) in WORTE.items():
        e[k] = roh.get(k) or looks.MATERIAL.get(name, {}).get(k, grund)
        if e[k] not in erlaubt:
            raise Fehler(f'Look value {k}: "{e[k]}" does not exist. Available: {", ".join(erlaubt)}')
    for k, v in roh.items():
        if k in ("name", "fokus", "dunstfarbe", *WORTE) or v is None:
            continue
        if k not in WERTE:
            raise Fehler(f'Look value "{k}" unknown. Allowed: name, {", ".join([*WORTE, *WERTE])}, fokus, dunstfarbe')
        _, a, z = WERTE[k]
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not a <= v <= z:
            raise Fehler(f"Look value {k}: number {a} to {z}, got {v!r}")
        e[k] = v
    if 0 < e["balken"] < 1:
        raise Fehler("Look value balken: aspect ratio such as 2.39 or 1.85, 0 = off")
    for k in MIT_STAERKE:
        e[k] *= e["staerke"]
    farbe = roh.get("dunstfarbe")
    if farbe is not None and not (isinstance(farbe, str) and len(farbe) == 7 and farbe[0] == "#" and all(c in "0123456789abcdefABCDEF" for c in farbe[1:])):
        raise Fehler('Look value dunstfarbe: "#rrggbb"')
    return e | {"name": name, "fokus": fokus_liste(roh.get("fokus")), "dunstfarbe": farbe}


def fokus_liste(f):
    """Number (metres), object name or [{t, auf}] -> [(t, auf)] or None."""
    if f is None:
        return None
    liste = f if isinstance(f, list) else [{"t": 0, "auf": f}]
    gut = lambda x: isinstance(x, dict) and set(x) == {"t", "auf"} and isinstance(x["t"], (int, float)) and (isinstance(x["auf"], str) or isinstance(x["auf"], (int, float)) and x["auf"] > 0)
    if not liste or not all(gut(x) for x in liste):
        raise Fehler('fokus: metres, object name or [{"t": seconds, "auf": metres or object}]')
    return sorted(((x["t"], x["auf"]) for x in liste), key=lambda x: x[0])


def tafel(e, farbe=None):
    """Colour table (n, n, n, 3), blue first. farbe from angleich_werte(): the matching comes before the look, so every shot sees the same one."""
    if e["name"] in looks.LOOKS:
        t = looks.tafel(e["name"], e["haut"])
    else:
        t = looks.lies_cube(e["name"])
    s, n = e["staerke"], t.shape[0]
    r = looks.raster(n)
    x = np.clip(r + (t - r) * s, 0, 1)
    if e["kurve"]:  # additional gentle S-curve with soft ends
        x = x + e["kurve"] * 0.35 * (x * x * (3 - 2 * x) - x)
    x = x.reshape(n, n, n, 3)
    return x if farbe is None else abtasten(x, angleichen(r, farbe))


def abtasten(t, x):
    """Colours x (..., 3) through the colour table t, linear in between."""
    n = t.shape[0]
    p = np.clip(x, 0, 1) * (n - 1)
    i = np.minimum(p.astype(int), n - 2)
    f, aus = p - i, 0
    for k in range(8):
        e = np.array([k & 1, k >> 1 & 1, k >> 2])
        j = i + e
        aus = aus + np.where(e, f, 1 - f).prod(-1, keepdims=True) * t[j[..., 2], j[..., 1], j[..., 0]]
    return aus.astype(np.float32)


def lut_filter(e):
    t = tafel(e)
    return ImageFilter.Color3DLUT(t.shape[0], t.reshape(-1).tolist())


def stufe(e, b, h, ton=(0.0, 1.0, 1.0), seed=1, farbe=None):
    """Lens, film stock and colour (linse.py). The values of the look amplify what lens and film do by themselves."""
    mal = lambda k: (e[k] / looks.EFFEKTE[k]) ** 0.7
    return linse.Stufe(b, h, tafel(e, farbe), e["linse"], e["material"], ton, korn=mal("korn"), hof=mal("halation"), schein=mal("bloom"), rand=mal("rand"), staerke=e["staerke"], seed=seed)


# ---------- Input and output ----------


def sonde(video):
    p = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=width,height,r_frame_rate,nb_read_packets", "-of", "json", str(video)], capture_output=True, text=True)
    try:
        s = json.loads(p.stdout)["streams"][0]
        z, n = s["r_frame_rate"].split("/")
        return int(s["width"]), int(s["height"]), f"{z}/{n}", int(z) / int(n), int(s["nb_read_packets"])
    except (KeyError, IndexError, ValueError, ZeroDivisionError):
        raise Fehler(f"{video}: not a readable video")


def bilder(video, b, h, filter_=None):
    vf = ["-vf", filter_] if filter_ else []
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-nostdin", "-i", str(video), "-map", "0:v:0", *vf, "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    try:
        while len(roh := p.stdout.read(b * h * 3)) == b * h * 3:
            yield np.frombuffer(roh, np.uint8).reshape(h, b, 3)
    finally:
        p.kill()
        p.stdout.close()
        p.wait()


class Lauf:
    """Depth and masks of the engine, matching the video size, frame by frame."""

    def __init__(self, ordner, b, h, n, video=None):
        ordner = Path(ordner)
        a = json.loads((ordner / "auftrag.json").read_text())
        self.mb, self.mh = a["groesse"]
        if abs(self.mb * h - b * self.mh) > 0.02 * b * self.mh:
            raise Fehler(f"Run {ordner} is {self.mb}x{self.mh}, the video {b}x{h}: different aspect ratio")
        self.b, self.h, self.anzahl = b, h, a["bilder"]
        if a["bilder"] != n:
            print(f"Note: video has {n} frames, the run {a['bilder']}", file=sys.stderr)
        self.nah, self.fern = json.loads((ordner / "bericht.json").read_text())["tiefe_m"]
        self.objekte = {o["id"]: o for o in a["objekte"]}
        akte = Path(video).with_suffix(".json") if video else ordner
        ohne = a.get("ohne", {}) if akte.is_file() and json.loads(akte.read_text()).get("sicht") else {}  # as in lauf.py: dust that nobody has painted yet blurs nothing
        self.tiefe = ordner / ohne["tiefe"] if "tiefe" in ohne else ordner / "tiefe.mkv" if (ordner / "tiefe.mkv").exists() else ordner / "tiefe.mp4"
        self.masken = ordner / ohne.get("masken", a["masken"])
        if not self.tiefe.exists() or not self.masken.exists():
            raise Fehler(f"{ordner}: tiefe or masken missing")

    def __iter__(self):
        """(reciprocal of the distance in 1/m (h, w), object numbers (mh, mw))."""
        z = bilder(self.tiefe, self.b, self.h, f"scale={self.b}:{self.h}:flags=bilinear")
        letzt = None
        with gzip.open(self.masken) as m:
            while True:
                t = next(z, None)
                roh = m.read(self.mb * self.mh)
                if t is not None and len(roh) == self.mb * self.mh:
                    inv = t[..., 0].astype(np.float32) / 255 * (1 / self.nah - 1 / self.fern) + 1 / self.fern
                    letzt = inv, np.frombuffer(roh, np.uint8).reshape(self.mh, self.mb)
                if letzt is None:
                    raise Fehler(f"{self.tiefe}: empty")
                yield letzt  # if the run is shorter, its last frame stays in effect


def fenster(quelle, r):
    """Yields per frame (neighbours, position of the middle). At start and end the window stays symmetric."""
    puffer, i = deque(), 0
    for x in quelle:
        puffer.append(x)
        while len(puffer) > i + r:
            k = min(r, i)
            yield list(puffer)[i - k : i + k + 1], k
            i += 1
            while i > r:
                puffer.popleft()
                i -= 1
    while i < len(puffer):
        k = min(r, i, len(puffer) - 1 - i)
        yield list(puffer)[i - k : i + k + 1], k
        i += 1


# ---------- Effects ----------


def pil(a):
    return Image.fromarray(np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8))


def feld(im):
    return np.asarray(im, np.float32) / 255


def weich(a, radius):
    return feld(pil(a).filter(ImageFilter.GaussianBlur(float(radius))))


def tonwerte(proben, e):
    return linse.tonwerte(proben, e["tonwert"] * min(1, e["staerke"]))


GRAU = 0.06  # this much grey a clip has to show for its colour cast to mean anything


def anlauf(y):
    """A colour cast grows with brightness, as with a wrong white balance. Full from mid grey."""
    return np.clip(y / 0.35, 0.1, 1)


def angleichen(x, farbe):
    """farbe (blue, red, gamma): shift the colour cast and match brightness. Less in the shadows, else they tip into the opposite colour. Highlights move only halfway: that is mostly sky."""
    y = np.maximum((x @ LUMA)[..., None], 1e-3)
    x = x * y ** (farbe[2] - 1)
    y = (x @ LUMA)[..., None]
    f = anlauf(y) * (1 - 0.5 * looks.glatt(0.55, 1, y))
    r, b = x[..., :1] + farbe[1] * f, x[..., 2:] + farbe[0] * f
    return np.clip(np.concatenate([r, (y - LUMA[0] * r - LUMA[2] * b) / LUMA[1], b], -1), 0, 1).astype(np.float32)


def statistik(video, e):
    """(blue cast, red cast, mean brightness, share of grey, how certain), measured after stretching the tonal values. The nearly grey surfaces give away the cast (paving, asphalt, plaster, shadows).
    The mean of the picture is no good for this: a red umbrella is no red cast. None for a single-colour table."""
    x = [f.astype(np.float32) / 255 for i, f in enumerate(bilder(video, 192, 128, "scale=192:128:flags=area")) if i % 8 == 0]
    if not x:
        raise Fehler(f"{video}: no frames")
    s, w, gamma = tonwerte(x, e)
    x = (np.clip((np.stack(x) - s) / (w - s), 0, 1) ** gamma).reshape(-1, 3)
    y, spitze = x @ LUMA, x.max(-1)
    if np.ptp(np.percentile(y, [5, 95])) < 0.1:  # single-colour card: nothing to match
        return None
    satt, hell = (spitze - x.min(-1)) / np.maximum(spitze, 0.05), looks.glatt(0.05, 0.12, y) * (1 - looks.glatt(0.5, 0.65, y))
    grau, matt = (hell * (1 - looks.glatt(von, bis, satt)) for von, bis in ((0.1, 0.25), (0.2, 0.4)))
    # truly grey things are reliable. If there is little of them, everything may be tinted, then dull colours count too. But those can also be brick, wood or skin: only half reliable
    sicher = 1.0 if grau.mean() >= max(GRAU, 0.4 * matt.mean()) else 0.5
    grau = grau if sicher == 1 else matt

    def mitte(werte):
        o = np.argsort(werte)
        summe = np.cumsum(grau[o])
        if summe[-1] < 1e-6:
            return 0.0
        return werte[o][min(np.searchsorted(summe, summe[-1] / 2), len(o) - 1)]

    return np.array([mitte((x[:, 2] - y) / anlauf(y)), mitte((x[:, 0] - y) / anlauf(y)), np.median(y), grau.mean(), sicher])


def angleich_werte(stat, ziel, anteil):
    """Careful and limited: different shots show different things. If one shows hardly any grey, its cast cannot be measured and stays. Brightness goes only halfway: a meadow is brighter than the forest next to it."""
    stich = np.nan_to_num(np.clip(ziel[:2] - stat[:2], -0.06, 0.06)) * anteil * stat[4] * looks.glatt(0.01, GRAU, stat[3])
    a, z = np.clip([stat[2], ziel[2]], 0.02, 0.98)
    return float(stich[0]), float(stich[1]), float(np.clip(np.log(z) / np.log(a), 0.8, 1.25) ** (anteil / 2))


class Fokus:
    def __init__(self, liste, lauf, fps):
        self.liste, self.lauf, self.fps, self.alt = liste, lauf, fps, {}
        for _, auf in liste or []:
            if isinstance(auf, str) and auf not in lauf.objekte:
                raise Fehler(f'fokus: object "{auf}" does not exist. Available: {", ".join(lauf.objekte)}')

    def weite(self, auf, inv, m):
        """Reciprocal of the distance that is focused on."""
        if not isinstance(auf, str) and auf is not None:
            return 1 / auf
        if auf is None:  # people first, else all objects, else the middle of the picture
            nummern = [o["nummer"] for o in self.lauf.objekte.values() if o.get("person")] or [o["nummer"] for o in self.lauf.objekte.values()]
        else:
            nummern = [self.lauf.objekte[auf]["nummer"]]
        klein = inv[(np.arange(m.shape[0]) * inv.shape[0] // m.shape[0])[:, None], np.arange(m.shape[1]) * inv.shape[1] // m.shape[1]]
        da = np.isin(m, nummern)
        if da.sum() > 30:
            w = float(np.percentile(klein[da], 70 if auf is None else 60))  # with several, rather the front one
        else:
            h, b = inv.shape
            w = self.alt.get(auf) or float(np.median(inv[h * 2 // 5 : h * 3 // 5, b * 2 // 5 : b * 3 // 5]))
        w = w if auf not in self.alt else 0.6 * self.alt[auf] + 0.4 * w  # follow calmly
        self.alt[auf] = w
        return w

    def __call__(self, i, inv, m):
        if not self.liste:
            return self.weite(None, inv, m)
        t = i / self.fps
        davor = [x for x in self.liste if x[0] <= t] or self.liste[:1]
        jetzt = self.weite(davor[-1][1], inv, m)
        if len(davor) < 2:
            return jetzt
        u = float(looks.glatt(0, 0.8, t - davor[-1][0]))  # focus moves over in 0.8 s
        return self.weite(davor[-2][1], inv, m) * (1 - u) + jetzt * u


def kasten(a, r):
    """Mean over the square 2r+1, edge repeated."""
    for achse in (0, 1):
        n = a.shape[achse]
        s = np.cumsum(np.pad(a, [(r + 1, r) if i == achse else (0, 0) for i in range(2)], "edge"), achse, dtype=np.float64)
        a = (np.take(s, range(2 * r + 1, n + 2 * r + 1), achse) - np.take(s, range(n), achse)) / (2 * r + 1)
    return a.astype(np.float32)


def an_kanten(x, werte):
    """Guided filter: pulls a map from the engine to the edges of the video frame, because the model does not hit them to the pixel."""
    h, b = werte.shape
    groesse = (b // 2, h // 2)
    i = feld(pil(x).convert("L").resize(groesse, Image.BOX))
    p = np.asarray(Image.fromarray(werte).resize(groesse, Image.BILINEAR), np.float32)
    r = max(2, b // 100)
    mi, mp = kasten(i, r), kasten(p, r)
    skala = max(float(p.max()), 1e-6)
    steigung = (kasten(i * p, r) - mi * mp) / (kasten(i * i, r) - mi * mi + 2e-3)
    aus = kasten(steigung, r) * i + kasten(mp - steigung * mi, r)
    aus = np.clip(aus, 0, skala).astype(np.float32)
    return np.asarray(Image.fromarray(aus).resize((b, h), Image.BILINEAR), np.float32)


def passung(x, inv):
    """-1..1: do the engine's depth edges lie where the video has edges too? None: no depth edges to check."""
    h, b = inv.shape
    g = (b // 4, h // 4)
    bild = np.asarray(pil(x).convert("L").resize(g, Image.BOX), np.float32)
    t = np.asarray(Image.fromarray(inv).resize(g, Image.BOX), np.float32)
    betrag = lambda a: np.hypot(*np.gradient(a))
    d = betrag(t)
    kante = d > 0.12 * np.maximum(t, 0.05)  # jump in distance, not the slanted floor surface
    if kante.sum() < 30:
        return None
    e = betrag(bild)
    stark = Image.fromarray(((e > np.percentile(e, 85)) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3))
    stark = np.asarray(stark) > 0
    zufall = float(stark.mean())
    return (float(stark[kante].mean()) - zufall) / max(1 - zufall, 1e-6)


def tiefenunschaerfe(x, inv, fokus, staerke):
    h, b = inv.shape
    # circle of confusion of a lens: proportional to |1/focus - 1/distance|
    coc = np.minimum(np.abs(inv - fokus) * staerke * b * 0.028, staerke * b * 0.008).astype(np.float32)
    coc = an_kanten(x, np.maximum(coc - 0.6, 0).astype(np.float32))
    groesst = float(coc.max())
    if groesst < 0.5:
        return x
    # keep the sharpness a little beyond the outline: the video model does not hit the engine's edge to the pixel
    skala = 255 / groesst
    c8 = Image.fromarray((coc * skala).astype(np.uint8))
    c8 = c8.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(b / 500))
    coc = np.asarray(c8, np.float32) / skala
    stufen = [x]
    radien = [0, groesst / 4, groesst / 2, groesst]
    for r in radien[1:]:
        w = np.clip(coc / r, 0.04, 1).astype(np.float32)  # sharp areas barely count, else they get a halo
        zaehler, nenner = weich(x * w[..., None], r * 0.7), weich(w, r * 0.7)
        stufen.append(np.clip(zaehler / np.maximum(nenner, 0.02)[..., None], 0, 1))
    aus = x
    for k in range(1, 4):
        t = np.clip((coc - radien[k - 1]) / (radien[k] - radien[k - 1]), 0, 1)[..., None]
        aus = aus * (1 - t) + stufen[k] * t
    return aus


def versatz(a, b):
    """Common shift of two grey images (phase correlation): (dx, dy) from a to b."""
    fen = np.outer(np.hanning(a.shape[0]), np.hanning(a.shape[1]))
    f = np.fft.rfft2((b - b.mean()) * fen) * np.conj(np.fft.rfft2((a - a.mean()) * fen))
    k = np.fft.irfft2(f / (np.abs(f) + 1e-6), a.shape)
    y, x = np.unravel_index(np.argmax(k), k.shape)
    if k[y, x] < 0.05:  # nothing reliable
        return np.zeros(2)

    def fein(m, i, p, q):  # parabola through three points: position to fractions of a pixel
        n = p - 2 * m + q
        return i if n == 0 else i + 0.5 * (p - q) / n

    h, w = k.shape
    dx = fein(k[y, x], x, k[y, (x - 1) % w], k[y, (x + 1) % w])
    dy = fein(k[y, x], y, k[(y - 1) % h, x], k[(y + 1) % h, x])
    return np.array([(dx + w / 2) % w - w / 2, (dy + h / 2) % h - h / 2])


def verwischt(x, v):
    """Mean over shifted copies along v = (dx, dy) in pixels, edge is repeated."""
    n = int(min(16, math.ceil(math.hypot(*v)) + 1))
    h, b = x.shape[:2]
    aus = np.zeros_like(x)
    for t in np.linspace(-0.5, 0.5, n):
        ys = np.clip(np.arange(h) + int(round(v[1] * t)), 0, h - 1)
        xs = np.clip(np.arange(b) + int(round(v[0] * t)), 0, b - 1)
        aus += x[ys][:, xs]
    return aus / n


def bewegungsunschaerfe(x, nachbarn, k, lauf, staerke):
    """Background: camera motion from the video. Objects: path of their mask from the engine. Shutter 180 degrees."""
    vor, nach = max(0, k - 1), min(len(nachbarn) - 1, k + 1)
    if nach == vor:
        return x
    je = nach - vor
    h, b = x.shape[:2]
    grau = [np.asarray(Image.fromarray(nachbarn[j][0]).convert("L").resize((b // 4, h // 4), Image.BILINEAR), np.float32) for j in (vor, nach)]
    grenze = b * 0.04
    kurz = lambda v: v * min(1, grenze / max(1e-6, float(np.hypot(*v))))
    grund = kurz(versatz(*grau) * 4 / je * 0.5 * staerke)
    aus = verwischt(x, grund) if np.hypot(*grund) > 1.2 else x
    if lauf is None:
        return aus
    m0, m, m1 = (nachbarn[j][1][1] for j in (vor, k, nach))
    for o in lauf.objekte.values():
        nr = o["nummer"]
        hier = m == nr
        a, z = m0 == nr, m1 == nr
        if hier.sum() < 50 or a.sum() < 50 or z.sum() < 50 or not 0.75 < a.sum() / z.sum() < 1.33:  # cut off by the frame, occlusion: path unknown
            continue
        (ya, xa), (yz, xz) = np.nonzero(a), np.nonzero(z)
        v = kurz(np.array([(xz.mean() - xa.mean()) * b / m.shape[1], (yz.mean() - ya.mean()) * h / m.shape[0]]) / je * 0.5 * staerke)
        if np.hypot(*(v - grund)) < 1:
            continue
        deck = np.asarray(Image.fromarray(hier.astype(np.uint8) * 255).resize((b, h), Image.BILINEAR).filter(ImageFilter.GaussianBlur(float(1 + np.hypot(*v) / 3))), np.float32)[..., None] / 255
        aus = aus * (1 - deck) + (verwischt(x, v) if np.hypot(*v) > 1.2 else x) * deck
    return aus


# ---------- Flow ----------


def brauche_lauf(e):
    return e["unschaerfe"] > 0 or e["dunst"] > 0 or e["fokus"] is not None


def finde_lauf(video, wahl):
    o = Path(wahl) if wahl else Path(video).resolve().parent
    if (o / "auftrag.json").exists() and (o / "bericht.json").exists():
        return o
    if wahl:
        raise Fehler(f"--lauf {wahl}: not a run folder (auftrag.json, bericht.json)")
    return None


def vertrauen(video, daten, b, h):
    """(fit, 0..1 how far depth and masks may be trusted), measured on every 12th frame."""
    werte = [passung(f.astype(np.float32) / 255, d[0]) for i, (f, d) in enumerate(zip(bilder(video, b, h), iter(daten))) if i % 12 == 0]
    werte = [w for w in werte if w is not None]
    if not werte:  # no depth edges: nothing that could be off
        return None, 1.0
    w = float(np.median(werte))
    return w, float(looks.glatt(0.15, 0.45, w))


def rechne(video, ziel, e, lauf=None, farbe=None, seed=1):
    """One clip. e from einstellungen(), farbe from angleich_werte()."""
    video, ziel = Path(video), Path(ziel)
    if not video.is_file():
        raise Fehler(f"{video} is missing")
    if ziel.resolve() == video.resolve():
        raise Fehler("Target and source are the same file")
    b, h, rate, fps, n = sonde(video)
    ordner = finde_lauf(video, lauf)
    if ordner is None and brauche_lauf(e):
        raise Fehler(f"{video}: depth of field, haze and focus need the run folder (--lauf)")
    daten = Lauf(ordner, b, h, n, video) if ordner and (brauche_lauf(e) or e["bewegung"] > 0) else None
    guete, trau = None, 1.0
    if daten and e["pruefung"]:
        guete, trau = vertrauen(video, daten, b, h)
        if trau < 1:
            print(f"Note: {video.name}: the engine's depth fits the video poorly ({guete:.2f}). Depth of field, haze, object motion at {trau:.0%}. Force with: pruefung 0", file=sys.stderr)
            e = e | {"unschaerfe": e["unschaerfe"] * trau, "dunst": e["dunst"] * trau}
    proben = [f.astype(np.float32) / 255 for i, f in enumerate(bilder(video, 288, 160, "scale=288:160:flags=area")) if i % 8 == 0]
    glas = stufe(e, b, h, tonwerte(proben, e), seed, farbe)
    balken = max(0, round((h - b / e["balken"]) / 2)) if e["balken"] else 0
    fokus = Fokus(e["fokus"], daten, fps) if daten and e["unschaerfe"] > 0 else None
    dunstfarbe = np.array([int(e["dunstfarbe"][i : i + 2], 16) / 255 for i in (1, 3, 5)], np.float32) if e["dunstfarbe"] else None

    ziel.parent.mkdir(parents=True, exist_ok=True)
    teil = ziel.with_name(f".{ziel.stem}.teil{ziel.suffix}")
    kodierer = ["-c:v", "ffv1", "-level", "3", "-pix_fmt", "bgr0"] if ziel.suffix == ".mkv" else ["-vf", "crop=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-crf", "14", "-pix_fmt", "yuv420p", "-movflags", "+faststart"]
    aus = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{b}x{h}", "-r", rate, "-i", "-", "-i", str(video),
                            "-map", "0:v", "-map", "1:a?", "-c:a", "copy", *kodierer, str(teil)], stdin=subprocess.PIPE)
    hell = lambda f: float(f[::8, ::8].mean())
    quelle = ((f, d, hell(f)) for f, d in zip(bilder(video, b, h), iter(daten))) if daten else ((f, None, hell(f)) for f in bilder(video, b, h))
    fertig = 0
    try:
        for i, (nachbarn, k) in enumerate(fenster(quelle, 4)):
            f, d, _ = nachbarn[k]
            g = 1.0
            if e["entflimmern"] and len(nachbarn) > 2:
                um = [n_[2] for n_ in nachbarn]
                nah = [v for v in um if abs(v - um[k]) <= 0.06 * um[k]]  # larger jumps are intended: flash, light on
                g = 1 + (float(np.mean(nah)) / max(um[k], 1e-3) - 1) * e["entflimmern"]
            if not (e["bewegung"] > 0 or e["schaerfe"] or d is not None):  # nothing for the CPU to do
                y = glas(f, (np.eye(3) * g, np.zeros(3)))
                if balken:
                    y[:balken] = 0
                    y[h - balken :] = 0
                aus.stdin.write(y.tobytes())
                fertig += 1
                continue
            x = np.clip(f.astype(np.float32) / 255 * g, 0, 1)
            if e["bewegung"] > 0:
                x = bewegungsunschaerfe(x, nachbarn, k, daten if trau > 0.5 else None, e["bewegung"])
            if d is not None:
                inv, m = d
                if e["dunst"]:
                    z = 1 / np.maximum(inv, 1e-4)
                    a = ((1 - np.exp(-np.maximum(z - daten.nah * 1.5, 0) * e["dunst"] * 0.06)) * 0.75).astype(np.float32)
                    a = an_kanten(x, a)[..., None]
                    if dunstfarbe is None:  # colour of the sky or the distance from the first frame
                        weit = x[z > max(30, float(np.percentile(z, 85)))]
                        mittel = weit.mean(0) if len(weit) > 100 else np.array([0.7, 0.72, 0.75], np.float32)
                        grau = np.full(3, float(mittel @ LUMA), np.float32)
                        dunstfarbe = 0.8 * mittel + 0.2 * grau  # colour of the distance itself, else the sky gets darker
                    x = x * (1 - a) + dunstfarbe * a
                if fokus:
                    x = tiefenunschaerfe(x, inv, fokus(i, inv, m), e["unschaerfe"])
            if e["schaerfe"]:
                x = feld(pil(x).filter(ImageFilter.UnsharpMask(radius=max(0.8, b / 700), percent=round(90 * e["schaerfe"]), threshold=2)))
            y = glas(x)
            if balken:
                y[:balken] = 0
                y[h - balken :] = 0
            aus.stdin.write(y.tobytes())
            fertig += 1
        aus.stdin.close()
        if aus.wait() or fertig != n:
            raise Fehler(f"{ziel}: {fertig} of {n} frames written")
        teil.replace(ziel)
    finally:
        if aus.poll() is None:
            aus.kill()
            aus.wait()
        teil.unlink(missing_ok=True)
    return {"ziel": str(ziel), "bilder": fertig, "sekunden_video": round(fertig / fps, 3)} | ({} if guete is None else {"passung_tiefe": round(guete, 2)})


def mitte_der_gruppe(stats):
    """Brightness from all, colour cast only from clips with enough grey: a forest or a red wall says nothing about the cast of the street next to it. Below two: nan, no colour matching. Certain clips set the colour, uncertain ones only follow."""
    grau = [s for s in stats if s[3] >= GRAU]
    vorn = [s for s in grau if s[4] == 1] or grau
    return np.array([*(np.median(vorn, 0)[:2] if len(grau) > 1 else (np.nan, np.nan)), np.median(stats, 0)[2]])


def farben(clips, werte, stats):
    """Per clip the way to the common middle of its group (place and light, from src/film/film.js). Kitchen and street should not look alike."""
    gruppen = {}
    for c, s in zip(clips, stats):
        if s is not None:
            gruppen.setdefault(c.get("gruppe"), []).append(s)
    ziel = {g: mitte_der_gruppe(l) for g, l in gruppen.items() if len(l) > 1}
    return [angleich_werte(s, ziel[c.get("gruppe")], e["angleich"]) if s is not None and c.get("gruppe") in ziel else None for c, e, s in zip(clips, werte, stats)]


def statistik_wenn(c, e):
    return statistik(c["video"], e) if e["angleich"] else None


def rechne_clip(c, e, farbe):
    return rechne(c["video"], c["ziel"], e, c.get("lauf"), farbe)


def film(auftrag, reihe=map):
    """{"clips": [{video, ziel, look, lauf?, gruppe?}]}. reihe: map or ProcessPoolExecutor.map, then several clips at once."""
    clips = auftrag["clips"]
    werte = [einstellungen(c["look"]) for c in clips]  # check everything first
    stats = list(reihe(statistik_wenn, clips, werte)) if len(clips) > 1 else [None]
    for c, e, _ in zip(clips, werte, reihe(rechne_clip, clips, werte, farben(clips, werte, stats))):
        print(f"{Path(c['video']).name}: {e['name']}", flush=True)


def bogen(video, ziel, e_roh, spalten=4):
    b, h, _, _, n = sonde(video)
    for i, f in enumerate(bilder(video, b, h)):
        if i == n // 2:
            break
    bw = 480
    bh = round(h * bw / b)
    namen = [None, *looks.LOOKS]
    blatt = Image.new("RGB", (spalten * bw, math.ceil(len(namen) / spalten) * (bh + 22)), (20, 20, 20))
    stift = ImageDraw.Draw(blatt)
    for i, name in enumerate(namen):
        x = f.astype(np.float32) / 255
        if name:
            e = einstellungen(e_roh | {"name": name})
            x = stufe(e, b, h, linse.tonwerte([x[::4, ::4]], e["tonwert"]))(x).astype(np.float32) / 255
        ort = (i % spalten * bw, i // spalten * (bh + 22))
        blatt.paste(pil(x).resize((bw, bh), Image.LANCZOS), ort)
        stift.text((ort[0] + 6, ort[1] + bh + 4), name or "none (original)", fill=(230, 230, 230), font_size=14)
    blatt.save(ziel)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("video", nargs="?")
    a.add_argument("--look", help="name or .cube file")
    a.add_argument("--lauf", help="run folder with depth and masks")
    a.add_argument("-o", "--ziel")
    a.add_argument("--liste", action="store_true")
    a.add_argument("--bogen", action="store_true")
    a.add_argument("--film", help=argparse.SUPPRESS)
    a.add_argument("--pruefe", help=argparse.SUPPRESS)
    a.add_argument("--seed", type=int, default=1)
    for k in WERTE:
        a.add_argument("--" + k, type=float)
    for k, (_, erlaubt) in WORTE.items():
        a.add_argument("--" + k, choices=list(erlaubt))
    a.add_argument("--fokus", help="metres, object name or a pull such as 0:mann,2:frau")
    a.add_argument("--dunstfarbe", help="#rrggbb")
    a = a.parse_args()
    try:
        if a.liste:
            for name, (wofuer, _, _) in looks.LOOKS.items():
                print(f"{name:20} {wofuer}")
            return
        if a.pruefe:  # [look, ...] from src/film/film.js, before a long computation
            return [einstellungen(x) for x in json.loads(a.pruefe)] and None
        if a.film:
            return film(json.loads(Path(a.film).read_text()))
        if not a.video:
            raise Fehler("Video is missing (or --liste)")
        zahl = lambda s: float(s) if s.replace(".", "", 1).isdigit() else s
        fokus = None
        if a.fokus:
            try:
                fokus = [{"t": float(t), "auf": zahl(w)} for t, w in (x.split(":") for x in a.fokus.split(","))] if ":" in a.fokus else zahl(a.fokus)
            except ValueError:
                raise Fehler("--fokus: metres, object name or 0:mann,2:frau")
        roh = {"name": a.look, "fokus": fokus, "dunstfarbe": a.dunstfarbe} | {k: getattr(a, k) for k in [*WERTE, *WORTE]}
        v = Path(a.video)
        if not v.is_file():
            raise Fehler(f"{v} is missing")
        if a.bogen:
            ziel = Path(a.ziel) if a.ziel else v.with_name(f"looks-{v.stem}.png")
            bogen(v, ziel, roh)
            print(ziel)
            return
        e = einstellungen(roh)
        # never "video-*": else the cut would take the result for the newest video and apply the look twice
        ziel = Path(a.ziel) if a.ziel else v.with_name(f"look-{Path(e['name']).stem}-{v.stem.removeprefix('video-')}.mp4")
        los = time.time()
        r = rechne(v, ziel, e, a.lauf, seed=a.seed)
        dauer = time.time() - los
        print(json.dumps(r | {"sekunden_gerechnet": round(dauer, 2), "je_sekunde_video": round(dauer / r["sekunden_video"], 2)}))
    except (Fehler, ValueError, OSError, subprocess.CalledProcessError) as x:
        raise SystemExit(f"finish: {x}")


if __name__ == "__main__":
    main()
