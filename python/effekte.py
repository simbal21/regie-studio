"""The stage for effects: the model paints each late effect on its own, as a separate layer over an empty background. Code places the layer by depth in front of and behind the things in the finished frame.

So the picture below stays untouched, every effect can be changed on its own, and the model is exchangeable: it gets text, depth, start frame and size and returns a video (modell).
Claude says with the scene where (shape and depth), how (text per phase, "farbe", "leuchtet") and when. Light from effects is painted by the same model onto the finished frame, only its light is taken over (schein).

Usage: .venv-video/bin/python python/effekte.py <run> [--effekt welle] [--ab stark neu] [--tiefe 0.3 0.6] [--licht]
Paints only the layers, each shot once, for comparison. Afterwards <run>/proben holds: start frame, bare layer and result side by side.

Dark things such as black smoke are made over a white background, everything else over black: only that way can its density be read from the brightness.
"""

import numpy as np

import bearbeiten
import kern
import licht
import regionen

GRUND = {  # is the effect dark? {was} already names it at the head: if it appears only in the time pieces, the model likes to paint a face or a hand into the empty space. Without negations: what should not be in the picture the model otherwise knows all the more
    False: "{was}, filmed against a solid pure black background. The whole frame shows only {was}. Static camera, wide shot, stock footage for visual effects compositing, crisp fine-grained texture, overcast daylight from above. The background stays completely black.",
    True: "{was}, filmed against a solid pure white background. The whole frame shows only {was}. Static camera, wide shot, stock footage for visual effects compositing, crisp fine-grained texture. The background stays completely white.",
}
DUNKEL = 0.3  # brightness of "farbe" below which an effect is made against a white background
OHNE_ORT = ("schicht", "bild")  # everywhere in the picture, without a shape of its own
GRAU = np.array([0.299, 0.587, 0.114], np.float32)


# ---------- Where and when ----------

def spaete(l, art):
    """Effects of the scene that only come into being here, lights or everything else. What the base has already painted is in the frame and in its depth. A second layer over it would be a second copy, not a finer one."""
    if not l.auftrag.get("fahrplan"):
        return []
    return [e for e in (l.ganz or l).auftrag["effekte"] if "effekte" in e["stufen"] and "umwelt" not in e["stufen"] and (e["art"] == "licht") == (art == "licht")]


def ende(e):
    return e["start"] + e["anstieg"] + e["halten"] + e["abklingen"]


def zeitfenster(effekte, n, fps):
    """Frame numbers the model computes: from the frame before to the end, 8k + 1 of them. If the clip is shorter, the end runs on backwards."""
    a = max(0, int(np.ceil(min(e["start"] for e in effekte) * fps - 1e-6)) - 1)
    z = min(n, int(np.floor(max(ende(e) for e in effekte) * fps + 1e-6)) + 2)
    laenge = max(17, -(-(z - a - 1) // 8) * 8 + 1)
    a = max(0, min(a, n - laenge))
    nr = a + np.arange(laenge)
    return np.where(nr < n, nr, np.maximum(0, 2 * (n - 1) - nr))


def kraft(e, zeit):
    """Curve as in src/szene/effekte.js, without flicker: up, hold, fade out fast at first and then slowly."""
    x = np.asarray(zeit, float) - e["start"]
    hoch = np.clip(x / e["anstieg"], 0, 1) if e["anstieg"] > 0 else (x >= -1e-6).astype(float)
    aus = x - e["anstieg"] - e["halten"]
    ab = np.clip(1 - aus / e["abklingen"], 0, 1) ** 2 if e["abklingen"] > 0 else (aus <= 1e-6).astype(float)
    return np.where(x < -1e-6, 0, np.where(aus > 0, ab, hoch))


def beginn(e, zeit, blende=0.1):
    """0..1: grows in over two or three frames. What was already there before the cut, and a spark too short for this, are fully there at once."""
    x = np.asarray(zeit, float) - e["start"]
    return (x >= -1e-6) * (1.0 if e["start"] <= 0.02 or ende(e) - e["start"] < 3 * blende else np.clip(x / blende + 0.5, 0, 1))


def sichtbar(e, zeit, dauer, blende=0.1):
    """How strongly the layer applies. A shape with a place is fully there from the start, because the model lets it grow. What is everywhere in the frame comes with its rise, the model knows nothing of that. Both fade with their decay, and what lasts to the cut stays."""
    zeit, z = np.asarray(zeit, float), ende(e)
    an = np.minimum(beginn(e, zeit, blende), np.clip((zeit - e["start"]) / max(e["anstieg"], 1e-6), 0, 1) if e["form"] in OHNE_ORT and e["anstieg"] > blende else 1)
    if e["abklingen"] <= 0 and z >= dauer - 0.02:
        return an.astype(np.float32)
    aus = max(min(blende, (z - e["start"]) / 4), e["abklingen"])
    return (an * np.clip((z - zeit) / aus, 0, 1)).astype(np.float32)


def fuelle(e, zeit):
    """How dense the start frame is, 0..1. A shape with a place already grows in its depth, it is equally dense. Everything else comes with the rise."""
    if e["form"] in OHNE_ORT:
        return kraft(e, zeit)
    x = np.asarray(zeit, float) - e["start"]
    aus = np.clip((x - e["anstieg"] - e["halten"]) / max(e["abklingen"], 1e-6), 0, 1) if e["abklingen"] > 0 else 0
    return beginn(e, zeit) * (1 - 0.7 * aus)


# ---------- Depth ----------

def meter(d, bereich):
    """Depth map (near = 1) to metres, inverse of wert() in src/engine/buehne.js."""
    nah, fern = bereich
    return 1 / (np.asarray(d, np.float32) * (1 / nah - 1 / fern) + 1 / fern)


def gleiten(x, r):
    """Mean over (2r + 1)² around every point, (h, w) or (h, w, k), at the edge only over what exists."""
    def achse(x, a):
        n = x.shape[a]
        s = np.concatenate([np.zeros_like(np.take(x, [0], a), dtype=np.float64), np.cumsum(x, a, dtype=np.float64)], a)
        von, bis = np.maximum(0, np.arange(n) - r), np.minimum(n, np.arange(n) + r + 1)
        form = [1] * x.ndim
        form[a] = n
        return (np.take(s, bis, a) - np.take(s, von, a)) / (bis - von).reshape(form)

    return achse(achse(x, 0), 1).astype(np.float32)


def anschmiegen(x, grob, fein, r, eps=1e-3):
    """Fast guided filter (He and Sun 2015): edges in x move to the edges in the painted picture, because the model does not hit the engine's outlines to the pixel. x and grob small, fein the picture at full size."""
    g = grob.astype(np.float32) @ GRAU / 255
    mg, mx = gleiten(g, r), gleiten(x, r)
    a = (gleiten(g * x, r) - mg * mx) / (gleiten(g * g, r) - mg**2 + eps)
    a, c = gleiten(a, r), gleiten(mx - a * mg, r)
    h, b = fein.shape[:2]
    return gross(a, h, b) * (fein.astype(np.float32) @ GRAU / 255) + gross(c, h, b)


def zuordnen(x, bild, r):
    """Who is in front? The model often paints a head or a crate some pixels next to the engine's outline. Closer than r to a step in x, it is therefore not the engine that counts but which side nearby has the same colour.

    x (h, w) in 0..1, 0 is front, bild (h, w, 3) at the same size. Further from the step x stays as it is.
    Near the step the engine still counts a little too: a hand is so narrow that no point of it is far enough away.
    In doubt the front one wins: dark background next to dark hair is not noticed, a clipped head is.
    """
    h, b = x.shape
    rand = lambda y, n: np.pad(y, [(n, n), (n, n), *[(0, 0)] * (y.ndim - 2)], "edge")
    um = rand(x, 1)
    sprung = np.max([np.abs(um[1 + j : h + 1 + j, 1 + i : b + 1 + i] - x) for j, i in ((0, 1), (1, 0), (0, -1), (-1, 0))], 0) > 0.15
    unklar = gleiten(sprung.astype(np.float32), r) > 1e-4
    ys, xs = np.nonzero(unklar)
    if not len(ys):
        return x
    n = 2 * r + 2
    farbe, wert, klar = rand(bild.astype(np.float32), n), rand(x, n), rand((~unklar).astype(np.float32), n)
    ich, summe, gewicht = bild[ys, xs].astype(np.float32), 0.02 * x[ys, xs], np.full(len(ys), 0.02, np.float32)
    for j in range(-n, n + 1):
        for i in range(-n, n + 1):
            if (fern := j * j + i * i) > n * n:
                continue
            q = (ys + n + j, xs + n + i)
            w = (1 + 5 * (1 - wert[q])) * np.where(klar[q] > 0, 1, 0.2) * np.exp(-((farbe[q] - ich) ** 2).sum(-1) / (2 * 14**2) - fern / (n * n))
            summe, gewicht = summe + w * wert[q], gewicht + w
    aus = x.copy()
    aus[ys, xs] = summe / gewicht
    return aus


def gross(x, h, b):
    from PIL import Image

    return x if x.shape == (h, b) else np.asarray(Image.fromarray(np.asarray(x, np.float32)).resize((b, h), Image.Resampling.BILINEAR))


def verwischen(x, r):
    """Soft in three averages, close to a bell curve."""
    for _ in range(3):
        x = gleiten(x, max(1, round(r)))
    return x


def raum(vorn, hinten, luft=0.06):
    """From the engine's shape, the region in which the layer may apply: (hull 0..1, front, back) with a soft falloff all around. Smoke does not keep to an outline, so it does not end at one either. For small things the falloff is narrower, so that it always applies fully at its centre."""
    da = (vorn > 0).astype(np.float32)
    if da.all() or not da.any():
        return da, vorn, hinten
    zeilen, spalten = np.flatnonzero(da.any(1)), np.flatnonzero(da.any(0))
    schmal = da.sum() / max(np.ptp(zeilen), np.ptp(spalten), 1)  # about the width of a column, the diameter of a sphere
    r = np.clip(schmal / 2, luft / 4 * max(vorn.shape), luft * max(vorn.shape))
    nah = verwischen(da, r)
    huelle = np.maximum(np.clip(nah / min(0.35, 0.6 * float(nah.max())), 0, 1), da if schmal < 2 * r else 0)
    fuelle = lambda x: np.where(da > 0, x, verwischen(x * da, r) / np.maximum(nah, 1e-4))
    return huelle * huelle * (3 - 2 * huelle), fuelle(vorn), fuelle(hinten)


# ---------- What the model gets ----------

def wolkenfeld(n, h, b, saat, zellen=(5, 11, 23), tempo=0.12):
    """Soft noise (n, h, w) in 0..1 that changes slowly. Start frame for the layer, so that the model paints puffs instead of a sphere."""
    from PIL import Image

    aus, summe = np.zeros((n, h, b), np.float32), 0
    for i, z in enumerate(zellen):
        w, zufall = 0.55**i, np.random.default_rng([abs(int(saat)), i])
        takte = int(np.ceil((n - 1) * tempo * (i + 1))) + 2
        punkte = zufall.random((takte, max(2, round(z * h / max(h, b))) + 1, max(2, round(z * b / max(h, b))) + 1), np.float32)
        felder = [np.asarray(Image.fromarray(p).resize((b, h), Image.Resampling.BICUBIC)) for p in punkte]
        for k in range(n):
            j, f = divmod(k * tempo * (i + 1), 1)
            f = f * f * (3 - 2 * f)
            aus[k] += w * (felder[int(j)] * (1 - f) + felder[int(j) + 1] * f)
        summe += w
    return np.clip((aus / summe - 0.5) * 1.8 + 0.5, 0, 1)


def verzerren(x, feld_y, feld_x, weg):
    """Shifts every point by up to weg pixels, so that the smooth outline of the helper shape becomes irregular."""
    h, b = x.shape
    y, z = np.mgrid[0:h, 0:b]
    return x[np.clip(np.rint(y + (feld_y - 0.5) * 2 * weg), 0, h - 1).astype(int), np.clip(np.rint(z + (feld_x - 0.5) * 2 * weg), 0, b - 1).astype(int)]


def startbild(e, vorn, hinten, bereich, staerke, saat):
    """Rough version of the layer: dense where the shape is thick, with puffs in it and a restless edge. (n, h, w, 3)."""
    n, h, b = vorn.shape
    feld = wolkenfeld(n, h, b, saat)
    if e["form"] in OHNE_ORT:
        dicht = 0.55 * np.clip((feld - 0.35) * 2, 0, 1)
    else:
        dick = np.where(vorn > 0, meter(hinten, bereich) - meter(vorn, bereich), 0)
        fy, fx = (wolkenfeld(n, h, b, saat + i) for i in (1, 2))
        dick = np.stack([gleiten(verzerren(x, y, z, 0.07 * b), max(1, h // 100)) for x, y, z in zip(dick, fy, fx, strict=True)])
        spanne = max(1e-3, float(np.percentile(dick[dick > 0], 70))) if (dick > 0).any() else 1
        dicht = (1 - np.exp(-3 * dick / spanne)) * (0.45 + 0.55 * feld)
    dicht = dicht * np.asarray(staerke, np.float32)[:, None, None]
    farbe = np.array(farbwerte(e.get("farbe") or "#b8b2aa"), np.float32)
    grund = 1.0 if ist_dunkel(e) else 0.0
    bild = grund * (1 - dicht[..., None]) + dicht[..., None] * farbe * (0.55 + 0.45 * feld[..., None])
    return np.clip(np.rint(bild * 255), 0, 255).astype(np.uint8)


def farbwerte(hex_):
    return tuple(int(hex_[i : i + 2], 16) / 255 for i in (1, 3, 5))


def ist_dunkel(e):
    return bool(e.get("farbe")) and not e.get("leuchtet") and float(np.dot(farbwerte(e["farbe"]), GRAU)) < DUNKEL


def steuertiefe(e, vorn):
    """Depth of this shape only over the full range, the empty space black. The edge is soft, it may fray. None for effects without a shape."""
    da = vorn > 0
    if e["form"] in OHNE_ORT or not da.any():
        return None
    lo, hi = np.percentile(vorn[da], [1, 99])
    x = np.where(da, 70 + 170 * np.clip((vorn - lo) / max(hi - lo, 1e-4), 0, 1), 0).astype(np.float32)
    r = max(1, vorn.shape[1] // 40)
    return np.stack([np.clip(verwischen(f, r), 0, 255) for f in x]).astype(np.uint8)


def grundtext(e):
    was = next((s["text"].strip().rstrip(".") for s in e["stuecke"] if s["text"]), e["id"])
    satz = GRUND[ist_dunkel(e)].format(was=was)
    if e["form"] in OHNE_ORT:  # fine dust across the whole picture otherwise turns into single flakes
        satz = satz.replace("The whole frame shows only", "It spreads evenly through the whole frame, from edge to edge and from near to far. The whole frame shows only")
    return satz[0].upper() + satz[1:]


def auftrag_fuer(e, fps, nr):
    """Job with this effect only: no place, no things, the texts at their times."""
    a = nr[0] / fps
    return {"fps": fps, "bilder": len(nr), "global": grundtext(e), "objekte": [], "effekte": [], "ablauf": [{"art": "look", "text": s["text"], "von": s["von"] - a, "bis": s["bis"] - a} for s in e["stuecke"]]}


def eingabe(l, e, n, fps, groesse, seed):
    """Everything the model gets for this effect: (frame numbers in the clip, job, start frame, depth or None). None if it is never in the frame."""
    vorn, hinten = l.effekttiefe(e)
    if not (vorn > 0).any():
        return None
    b, h = groesse
    nr = zeitfenster([e], n, fps)
    da = np.stack([gross((vorn[i] > 0).astype(np.float32), h, b) for i in nr]) > 0.5
    v, hi = (np.where(da, np.stack([gross(x[i], h, b) for i in nr]), 0) for x in (vorn, hinten))
    start = startbild(e, v, hi, l.auftrag["tiefe_m"], fuelle(e, nr / fps), seed)
    if e["art"] == "fest" and not ist_dunkel(e) and l.auftrag.get("licht"):  # a flash also falls on the dust. What it looks like there is painted by the model
        start = beleuchtet(start, lichtkarte(l)[nr], (l.ganz or l).effekte[nr] >> e["bit"] & 1, l.auftrag["licht"])
    return nr, auftrag_fuer(e, fps, nr), start, steuertiefe(e, v)


def beleuchtet(start, karte, eigen, lage):
    """Brightens the start frame where light falls on the shape (eigen), softly beyond its outline. The empty background stays empty."""
    h, b = start.shape[1:3]
    aus, r = start.copy(), b / 40
    for i in np.flatnonzero((karte.max(-1) * eigen).any((1, 2))):
        da = gross(eigen[i].astype(np.float32), h, b)
        nah = verwischen(da, r)
        k = np.stack([verwischen(gross(karte[i, ..., c].astype(np.float32), h, b) * da, r) for c in range(3)], -1) / np.maximum(nah, 0.05)[..., None] / 255
        aus[i] = np.clip(start[i] * (1 + lage["max"] * np.clip(k, 0, 1) ** lage["gamma"]) ** (1 / 2.2), 0, 255)
    return aus


def lichtkarte(l):
    """Where the engine sees the light of the effects falling, (n, h, w, 3). Only a hint."""
    return kern.lies_video(l.ordner / l.auftrag["licht"]["datei"])[0]


def modell(werk, auftrag, masken, tiefe, **wie):
    """The only call of a model in this stage, for the layers and for the light. Another model for effects takes the place of LTX exactly here."""
    werk.nur("ltx")
    werk.ltx.ton, werk.ltx.mit_ton = None, False
    return bearbeiten.ganz(werk.ltx, auftrag, masken, tiefe, **wie)


def vorgabe(start, ab="neu", zwei=False):
    """What the model gets from the start frame. Out of pure noise (neu) only the empty frame before the effect stays fixed, the start frame itself then plays no role."""
    leer = kern.AB[kern.ZWEI[ab][0] if zwei and ab in kern.ZWEI else ab][0] == 1 and np.ptp(start[0]) < 8
    return {"bild": start[0]} if leer else {"vorlage": start}


def male(werk, auftrag, start, tiefe, groesse, seed, ab, tiefe_staerke, zwei=False):
    """The layer (n, h, w, 3) from the model.

    If it is made from pure noise, only the empty frame before the effect stays fixed: otherwise the model adds floor or backdrop, and those can no longer be separated from dust.
    zwei: first at half, then at full size (kern.ZWEI). Costs more but gives finer puffs.
    """
    return modell(werk, auftrag, np.zeros(start.shape[:3], np.uint8), tiefe, groesse=groesse, seed=seed, ab=ab, tiefe_staerke=tiefe_staerke, zwei_stufen=zwei, **vorgabe(start, ab, zwei))


# ---------- Layer onto the picture ----------

def festigkeit(e, zeit):
    """0..1 per frame: you cannot see through a solid effect, not even while it is still growing (steht() in src/szene/effekte.js). While decaying it gets thin."""
    zeit = np.asarray(zeit, float)
    return np.where(zeit < e["start"] + e["anstieg"], beginn(e, zeit), kraft(e, zeit)) if e["art"] == "fest" else np.zeros(len(zeit))


def tief(d, r):
    """0..1: where there is still something dense all around at distance r (pixels). d: (n, h, w), already soft."""
    k, (h, b) = max(1, round(r / 4)), d.shape[1:]
    x = d[:, ::4, ::4]
    for a in (1, 2):
        rand = [(0, 0)] * 3
        rand[a] = (k, k)
        x = np.lib.stride_tricks.sliding_window_view(np.pad(x, rand, "edge"), 2 * k + 1, a).min(-1)
    return np.stack([gross(verwischen(np.clip((f - 0.45) / 0.2, 0, 1), k / 4), h, b) for f in x])


def verwehen(dicht, rein, gilt, wolke):
    """Smoke dissolves into wisps and does not turn transparent as a whole, else the picture looks double-exposed: the edge and the thin spots go first, the middle last. dicht, rein, wolke from wolkenfeld() (h, w), gilt 0..1."""
    da = dicht > 0.05
    if not 0 < gilt < 1 or not da.any():
        return dicht * gilt
    feld = 0.65 * verwischen(rein, max(dicht.shape) / 14) + 0.35 * verwischen(dicht, max(dicht.shape) / 90) + 0.5 * wolke
    unten, oben = np.percentile(feld[da], (5, 95))
    return dicht * np.clip((np.clip((feld - unten) / max(oben - unten, 1e-3), 0, 1) - 1.7 * (1 - gilt) + 0.7) / 0.7, 0, 1)


def dichte(ebene, dunkel, huelle, fest=0.0, form=None):
    """(dicht, rein), 0..1 per pixel: how dense the layer is, and how much of its colour comes from the effect. The rest is the empty background shining through.
    ebene (n, h, w, 3) and huelle (n, h, w), where the effect may be, at working size. fest: from festigkeit(). form (n, h, w): the engine's shape without falloff, without it the hull applies.

    Dark spots inside bright smoke are shadows and not holes, grey ones inside black smoke are light on its puffs. There it covers, and its colour is real. At the edge they are the background.
    Near-white in black smoke is a gap even in the middle, through which you can see.
    """
    x = ebene.astype(np.float32) / 255
    x = 1 - x.min(-1) if dunkel else x.max(-1)
    probe, drin = x[:, ::4, ::4], huelle[:, ::4, ::4]
    leer = probe[drin < 0.02]
    unten = float(np.clip(np.percentile(leer, 95) if leer.size > 200 else np.percentile(probe, 2), 0, 0.25)) + 0.02
    voll = probe[(drin > 0.5) & (probe > unten)]
    oben = max(unten + 0.15, float(np.percentile(voll, 90))) if voll.size > 200 else unten + 0.5
    grau = np.clip(((x - unten) / (oben - unten) - 0.3) / 0.2, 0, 1) if dunkel else 1
    d = np.clip((x - unten) / (oben - unten), 0, 1)
    fest = np.broadcast_to(np.reshape(np.asarray(fest, np.float32), (-1, 1, 1)), (len(d), 1, 1))
    innen = lambda y, t: np.stack([verwischen(f, y.shape[2] // t) for f in y])
    if fest.any():  # solid things are dense everywhere there is anything at all, also in shadow. Only while decaying does brightness count again
        umriss = np.clip((x - unten) / (0.25 * (oben - unten)), 0, 1)
        umriss = np.maximum(umriss, np.clip(innen(umriss, 24) * 4 - 2.2, 0, 1))  # closes gaps that are dense all around
        umriss = umriss * np.clip((innen(umriss, 72) - 0.3) / 0.45, 0, 1)  # dust has no cut edge
        mitten = tief((huelle if form is None else form).astype(np.float32), d.shape[2] / 24)  # deep inside the shape a shadow is not a hole where something is painted all around. A ring keeps its opening, because there is no shape there
        umriss = np.maximum(umriss, mitten * np.clip((innen(umriss, 14) - 0.15) / 0.2, 0, 1))
        rein = np.maximum(d, np.clip((innen(umriss, 72) - 0.6) / 0.3, 0, 1))
        d = np.maximum(d * (0.6 + 0.4 * fest), umriss * (0.45 + 0.55 * fest))
    else:
        if dunkel:  # there is light on the billows of black smoke. There grey is not transparent, at the rim it is
            drin = np.clip((innen(d, 72) - 0.7) / 0.2, 0, 1)
            d = np.clip((x - unten) / (oben * (1 - 0.28 * drin) - unten), 0, 1)
        weich = innen(d, 24)
        rein, d = (np.maximum(d, stark * grau * tief(weich, d.shape[2] / t)) for stark, t in ((1, 12), (0.95, 24)))
    return 1 - (1 - np.minimum(d, 0.995)) ** (1.8 + 0.7 * fest), rein


def stoff(ebene, rein, e, video):
    """The colour of the effect without its empty background, (n, h, w, 3) in 0..1, as bright and as tinted as if it stood in the scene's light.

    At thin spots the background shines through, which would give bright or dark fringes. It is factored out. Where there is almost only background, the colour of the dense part next to it applies, and where there is nothing dense, the one from Claude.
    Against a black background the light from sky and floor is missing, so the shadows are lifted.
    """
    soll, dunkel = np.array(farbwerte(e.get("farbe") or "#b8b2aa"), np.float32), ist_dunkel(e)
    x, r = ebene.astype(np.float32) / 255, max(2, ebene.shape[1] // 30)
    wert = x[:, ::4, ::4][(rein[:, ::4, ::4] > 0.98) & (dunkel | (x[:, ::4, ::4].max(-1) > 0.12))]  # black in bright dust is not its colour
    grund = (1 - rein)[..., None] if dunkel else 0
    x = np.clip((x - grund) / np.maximum(rein, 0.3)[..., None], 0, 1)
    if len(wert) >= 100:
        szene = np.percentile(video[:: max(1, len(video) // 8), ::8, ::8].astype(np.float32) @ GRAU / 255, 95)
        ziel = soll * min(1.0, float(szene) / 0.85)
        if dunkel:  # almost black cannot be brightened by multiplying it. If it stays too bright, for example at night, it gets darker in exactly that way instead
            k = np.clip(float(ziel @ GRAU) / max(float(np.median(wert, 0) @ GRAU), 0.01), 1, 1.8)  # against white the model paints it too black, its billows would hardly be visible
            x, wert = np.clip(x * k, 0, 1), wert * k
            mitte = np.median(wert, 0)
            schub = np.clip(ziel - mitte, -0.1, 0.15)
            x = np.clip(mitte + schub + (x - mitte) * min(1.0, float(szene) / 0.85), 0, 1) * min(1.0, float(ziel @ GRAU) / max(float((mitte + schub) @ GRAU), 0.01))
        else:
            x = np.clip(x * np.clip(ziel / np.maximum(np.percentile(wert, 75, 0), 0.02), 0.05, 2.2), 0, 1)
        soll = ziel
    ton, bunt = soll / max(float(soll @ GRAU), 0.01), x - (x @ GRAU)[..., None]
    fremd = np.linalg.norm(bunt - np.median(bunt[:, ::4, ::4][rein[:, ::4, ::4] > 0.98], 0), axis=-1) if len(wert) >= 100 else np.zeros(x.shape[:3], np.float32)
    anteil = 0.6 * np.exp(-((fremd / 0.12) ** 2))[..., None]  # the scene names the hue, against an empty background it easily drifts to blue or violet for the model. What is clearly coloured differently, such as a flame in the smoke, keeps its colour
    x = (1 - anteil) * x + anteil * np.clip((x @ GRAU)[..., None] * ton, 0, 1)
    aus = np.empty_like(x)
    for i, (f, w) in enumerate(zip(x, np.clip((rein - 0.7) / 0.25, 0, 1), strict=True)):
        g = (w * (f @ GRAU) ** 2)[..., None]
        f = f if dunkel else f + 0.45 * np.maximum(soll - f, 0)
        innen = (verwischen(f * w[..., None] ** 2, r) + 0.02 * soll) / (verwischen(w**2, r)[..., None] + 0.02)
        aus[i] = f * w[..., None] + innen * (1 - w[..., None])
        if not dunkel:  # no shadow is much darker than the bright area around it, else it looks like a hole
            aus[i] += 0.35 * np.maximum((verwischen(f * g, 4 * r) + 0.02 * soll) / (verwischen(g, 4 * r) + 0.02) - aus[i], 0)
    return aus


def lege(bild, farbe, dicht, e, form, tiefe, bereich, staerke, fest=0.0):
    """One frame of the layer over one frame of the video. farbe from stoff(), for glowing things the layer itself in 0..1. farbe, dicht, form = raum(...), tiefe at working size, bild at full size. Depths 0..1 with near = 1.

    In front of the effect lies what is nearer. Behind it disappears what is further away. In between it increases with the distance the view travels inside it. Solid things (0..1, from festigkeit()) hide what stands in them completely after just 30 cm.
    """
    huelle, vorn, hinten = form
    if staerke <= 0 or not huelle.any():
        return bild
    h, b = bild.shape[:2]
    a, z, s = meter(vorn, bereich), meter(hinten, bereich), meter(tiefe, bereich)
    davor = np.ones((h, b), np.float32)  # "bild" lies in front of everything
    if e["form"] != "bild":
        weg, klein = np.maximum(z - a, 0.05), kern.skaliere(bild[None], *tiefe.shape)[0]
        davor = np.clip((s - a) / (weg * (1 - fest) + np.minimum(weg, 0.3) * fest), 0, 1)
        davor = zuordnen(davor, klein, max(2, tiefe.shape[0] // 40))
        davor = np.clip(anschmiegen(davor, klein, bild, max(2, tiefe.shape[0] // 80)), 0, 1)
    voll, neu = gross(dicht, h, b), np.stack([gross(farbe[..., c], h, b) for c in range(3)], -1)
    da = 1 - (1 - np.minimum(voll * gross(huelle, h, b), 0.995)) ** davor
    alt, anteil = bild.astype(np.float32) / 255, (da / np.maximum(voll, 1e-3) * staerke)[..., None]
    da = (da * staerke)[..., None]
    aus = 1 - (1 - alt) * (1 - np.clip(neu * anteil, 0, 1)) if e.get("leuchtet") else alt * (1 - da) + neu * da
    return np.where(da > 1 / 512, np.clip(np.rint(aus * 255), 0, 255), bild).astype(np.uint8)


# ---------- Light ----------

def hell(x):
    """Linear brightness per channel."""
    return (x.astype(np.float32) / 255) ** 2.2


def stehend(pass_, je, gamma):
    """The light map for the start frame, light by light long enough for the model to see it: (map, on per light). After the first frame it groups eight each, a flash of two frames would be lost in that. So every light burns in whole groups of eight. How strong it is when is set afterwards by the scene (nur_licht).

    je: curve 0..1 per light. The engine has only one map for all together, so the frame in which a light is strongest always counts, along with the others.
    """
    je = np.asarray(je, float)
    staerke, an, aus = je.max(0), je > 0.02, np.zeros_like(pass_)
    if not an.any():
        return aus, an
    gut = np.flatnonzero(staerke >= min(0.1, 0.7 * staerke.max()))
    voll = lambda k: np.clip(np.rint(pass_[k] * staerke[k] ** (-1 / gamma)), 0, 255).astype(pass_.dtype)
    for i in np.flatnonzero(an.any(0)):  # its own image, so that the light stays in place even with a moving camera
        aus[i] = voll(gut[np.abs(gut - i).argmin()])
    for s, hier in zip(je, an, strict=True):
        for a in np.flatnonzero(hier & ~np.r_[False, hier[:-1]]):
            z = a + int(np.argmin(np.r_[hier[a:], False]))
            vor, nach = (a + 7) // 8 * 8 - 7 if a else 0, min((z + 6) // 8 * 8 + 1, len(s))
            karte = voll(a + int(s[a : min(z, vor + 8)].argmax()))  # what is short is in all frames of its groups
            kurz = z - a < 8
            aus[vor : z if kurz else a] = np.maximum(aus[vor : z if kurz else a], karte)
            aus[z:nach] = np.maximum(aus[z:nach], karte if kurz else aus[z - 1])
            hier[vor:nach] = True
    return aus, an


def nur_licht(alt, neu, echt, karte, lage, an=None):
    """Takes from the painted picture only how much brighter and how tinted each spot becomes. Shapes, face and fabric stay the old ones.

    echt: (n, h, w), the engine's light map 0..1 with the real curve. karte: the one the model painted with (still). Their ratio only gives when and where the painted light is weaker: the curve, a flicker, a lamp next to a flash.
    How strong it is overall and how it lies on skin, fabric and floor comes from the model. an: (n,), in which frames it should paint a light.
    """
    h, b = neu.shape[1:3]
    r, aus = max(2, h // 45), alt.copy()
    kl = kern.skaliere(alt, h, b)
    mehr = np.log((hell(neu) + 0.01) / (hell(kl) + 0.01))
    weich = lambda x: np.stack([verwischen(gross(k, h, b), h / 30) for k in x])
    zuwachs = lambda k: weich(np.log1p(lage["max"] * k ** lage["gamma"]))  # licht.auflegen computes the same way: E multiplies the light that is already there
    soll, gemalt, wo = zuwachs(echt), zuwachs(karte), np.clip(weich(karte) * 8, 0, 1)
    ruhig = karte.max((1, 2)) <= 0 if an is None else ~an
    if ruhig.any():
        mehr = mehr - np.median(mehr[ruhig], axis=(0, 1, 2))  # what the model paints brighter or darker even without light is not light
    mittel = lambda x: (x * wo).sum((1, 2)) / np.maximum(wo.sum((1, 2)), 1)
    mitte, plan = mittel(np.maximum(mehr, 0).mean(-1)), mittel(gemalt)
    if not (plan > 1e-3).any():
        return aus, 0.0
    spitze = float(np.percentile(mitte[~ruhig], 90)) if (~ruhig).any() else 0
    if spitze <= 0.02:
        return aus, 0.0
    for i in np.flatnonzero((soll.max((1, 2)) > 1e-3) & (plan > 1e-3)):
        gleich = ~ruhig & (plan > plan[i] / 2) & (plan < plan[i] * 2)  # a flash is measured against flashes, a lamp against the lamp
        ziel = plan[i] * float(np.percentile(mitte[gleich], 90) / np.percentile(plan[gleich], 90)) if gleich.any() else mitte[i]
        takt = np.clip(ziel / max(mitte[i], 0.2 * ziel, 1e-3), 0, 3)  # the model only gets the timing right to within eight frames, the scene knows it
        teil = np.clip((soll[i] + 1e-3) / (gemalt[i] + 1e-3), 0, 1)
        roh = np.clip(mehr[i], -0.3, 3) * (wo[i] * teil)[..., None] * takt
        feld = np.stack([anschmiegen(gleiten(roh[..., c], 1), kl[i], alt[i], r) for c in range(3)], -1)
        x = hell(alt[i])
        y = (x + 0.01) * np.exp(np.maximum(feld, 0)) - 0.01
        y = np.where(y > 0.7, 0.7 + 0.3 * np.tanh((y - 0.7) / 0.3), y)  # burns out softly
        aus[i] = np.where(feld > 0.01, np.clip(np.maximum(y, x) ** (1 / 2.2) * 255 + 0.5, 0, 255), alt[i])
    return aus, spitze


def schein(werk, l, video, fps, seed, groesse, ab, hinweis, roh=None, ablage=None, fertig=None):
    """The light of the effects: the model paints the scene in this time span once more, lit after Claude's text. The engine's light map only hints in the start frame where it falls."""
    lichter = spaete(l, "licht")
    if not lichter:
        return video, []
    basis, n = (l.ganz or l).fuer("umwelt"), len(video)
    nr = zeitfenster(lichter, n, fps)
    b, h = groesse
    fest = sum(1 << e["bit"] for e in spaete(l, "form") if e["art"] == "fest")
    pass_ = lichtkarte(l) * ((l.ganz or l).effekte & fest == 0)[..., None]  # what falls on the dust does not belong on the wall behind it
    lage, je = l.auftrag["licht"], [kraft(e, nr / fps) for e in lichter]
    karte, an = stehend(pass_[nr], je, lage["gamma"])
    start = kern.skaliere(video[nr], h, b)
    if hinweis:
        start = licht.auflegen(start, licht.glaetten(kern.skaliere(karte, h, b), None), lage, hinweis)
    a = regionen.fuers_video(dict(basis.auftrag, bilder=len(nr), effekte=lichter), True)
    schieb = lambda liste: [dict(x, von=x["von"] - nr[0] / fps, bis=x["bis"] - nr[0] / fps) for x in liste]
    a = dict(a, ablauf=schieb(a["ablauf"]), effekte=[dict(e, stuecke=schieb(e["stuecke"])) for e in a["effekte"]], objekte=[dict(o, zeitlich=schieb(o["zeitlich"])) for o in a["objekte"]])
    bits, da = (l.ganz or l).effekte[nr].copy(), karte.max(-1) >= max(1, 255 * (0.1 / lage["max"]) ** (1 / lage["gamma"]))
    for e, eigen in zip(a["effekte"], an, strict=True):  # its text applies while it burns in the start frame, and where it falls
        bits = np.where((da & eigen[:, None, None]), bits | 1 << e["bit"], bits & 255 - (1 << e["bit"])).astype(np.uint8)
        if eigen.any():
            brennt = np.flatnonzero(eigen) / fps
            e["stuecke"][0]["von"], e["stuecke"][-1]["bis"] = min(e["stuecke"][0]["von"], float(brennt[0])), max(e["stuecke"][-1]["bis"], float(brennt[-1]) + 1 / fps)
    neu = gemalt(fertig, "licht", len(nr)) if fertig else modell(werk, a, basis.masken[nr], basis.tiefe[nr], groesse=groesse, seed=seed, vorlage=start, ab=ab, effekte=bits, zwei_stufen=False)
    if ablage:
        kern.schreibe_video(ablage / "ebene-licht.mp4", neu, fps)
    if roh is not None:  # for viewing, see Proben
        roh.append(neu)
    echt, karte, aus = pass_[nr].max(-1).astype(np.float32) / 255, karte.max(-1).astype(np.float32) / 255, video.copy()
    einmal = np.unique(nr, return_index=True)[1]
    aus[nr[einmal]], spitze = nur_licht(video[nr[einmal]], neu[einmal], echt[einmal], karte[einmal], lage, an.any(0)[einmal])
    return aus, [{"licht": [e["id"] for e in lichter], "bilder": [int(nr[0]), int(nr.max()) + 1], "heller": round(float(np.exp(spitze)), 2)}]


# ---------- Stage ----------

def lege_alle(l, video, fps, ebenen):
    """All layers onto the video, the back ones first. ebenen: [(effekt, nr, bilder)]. Computes without a model, so it is quickly repeated."""
    szene, bereich = (l.ganz or l).fuer("umwelt").tiefe, l.auftrag["tiefe_m"]
    n, aus, stapel = len(video), video.copy(), []
    for e, nr, ebene in ebenen:
        vorn, hinten = l.effekttiefe(e)
        d = vorn[vorn > 0]
        stapel.append((float(np.median(d)) if d.size else 0, len(stapel), e, nr, ebene, vorn, hinten))
    for _, _, e, nr, ebene, vorn, hinten in sorted(stapel, key=lambda s: s[:2]):
        einmal = np.unique(nr, return_index=True)[1]
        nr, ebene = nr[einmal], kern.skaliere(ebene[einmal], *vorn.shape[1:])
        formen = [raum(vorn[i], hinten[i]) for i in nr]
        fest = festigkeit(e, nr / fps)
        dicht, rein = dichte(ebene, ist_dunkel(e), np.stack([f[0] for f in formen]), fest, vorn[nr] > 0)
        gilt, farbe = sichtbar(e, nr / fps, (n - 1) / fps), ebene.astype(np.float32) / 255 if e.get("leuchtet") else stoff(ebene, rein, e, video)
        weht = e["abklingen"] > 0.2 and e["form"] not in OHNE_ORT and not e.get("leuchtet")
        wolke = wolkenfeld(len(nr), *vorn.shape[1:], 7) if weht else None
        for k, i in enumerate(nr):
            da, staerke = dicht[k], float(gilt[k])
            if weht and i / fps > e["start"] + e["anstieg"]:
                da, staerke = verwehen(da, rein[k], staerke, wolke[k]), 1.0
            aus[i] = lege(aus[i], farbe[k], da, e, formen[k], gross(szene[i].astype(np.float32) / 255, *vorn.shape[1:]), bereich, staerke, float(fest[k]))
    return aus


def gemalt(ordner, name, n):
    """What the model has already painted, from the store of an earlier run."""
    if not (p := ordner / f"ebene-{name}.mp4").is_file():
        raise SystemExit(f"{p} is missing. The run did not paint or did not store this layer")
    x = kern.lies_video(p)[0]
    if len(x) != n:
        raise SystemExit(f"{p} has {len(x)} frames instead of {n}: the times in the scene are different by now")
    return x


def male_alle(werk, l, video, fps, seed, groesse, ab, tiefe_staerke, ablage=None, fertig=None, nur=None):
    """Paint every shape on its own and lay all on. ablage: folder in which the bare layers lie for viewing. fertig: folder they come from instead of being painted anew. nur: ids, else all."""
    ebenen, akte = [], []
    for e in spaete(l, "form"):
        if (nur and e["id"] not in nur) or (was := eingabe(l, e, len(video), fps, groesse, seed + e["bit"])) is None:
            continue
        nr, *rest = was
        ebene = gemalt(fertig, e["id"], len(nr)) if fertig else male(werk, *rest, groesse, seed + e["bit"], ab, tiefe_staerke)
        ebenen.append((e, nr, ebene))
        akte.append({"effekt": e["id"], "bilder": [int(nr[0]), int(nr.max()) + 1], "grund": "white" if ist_dunkel(e) else "black"})
        if ablage:
            for name, x in ((f"ebene-{e['id']}.mp4", ebene), (f"ebene-{e['id']}-start.mp4", rest[1])):
                kern.schreibe_video(ablage / name, x, fps)
    return (lege_alle(l, video, fps, ebenen) if ebenen else video), akte


# ---------- Samples ----------

def main():
    import argparse
    from pathlib import Path

    from PIL import Image

    import kette
    import lauf as laeufe
    import speicher

    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("lauf", type=Path)
    a.add_argument("--effekt", nargs="+", help="otherwise all")
    a.add_argument("--ab", nargs="+", default=["neu"], choices=kern.AB)
    a.add_argument("--tiefe", nargs="+", type=float, default=[0.6])
    a.add_argument("--seed", type=int, default=1)
    a.add_argument("--breite", type=int, default=576)
    a.add_argument("--zwei", action="store_true", help="first half, then full size, useful with --breite 1152 and --ab neu")
    a.add_argument("--licht", action="store_true", help="the light instead of the shapes, --ab then e.g. mittel stark")
    a.add_argument("--hinweis", nargs="+", type=float, default=[1.0], help="how strongly the engine's light map brightens the start frame, 0 = the model has only the text")
    a.add_argument("--gemalt", type=Path, help="folder of the chain with ebene-*.mp4 (kette/voll-s1): only lays them on again, without a model. With --effekt only the named shapes, --licht also takes the painted light")
    a.add_argument("--auf", type=Path, help="video underneath, else the base from the chain or the engine's picture")
    a = a.parse_args()
    ganz = laeufe.oeffne(a.lauf)
    l, fps, ziel, werk = ganz.fuer("effekte"), ganz.auftrag["fps"], ganz.ordner / "proben", kette.Werk()
    ziel.mkdir(exist_ok=True)
    auf = a.auf or next((p for profil in ("voll", "schnell") if (p := kette.ordner_von(ganz, profil, a.seed) / "2-oberflaeche.mkv").is_file()), None)
    video, groesse = kern.lies_video(auf)[0] if auf else ganz.fuer("umwelt").farbe, kette.im_format(ganz.auftrag, a.breite)
    if video is None:
        raise SystemExit("rohfarbe.mp4 is missing: render the run with --farbvideo or name a video with --auf")
    print("auf", auf or "the engine's picture", flush=True)
    if a.gemalt:
        if a.licht:
            video, _ = schein(werk, l, video, fps, a.seed, groesse, "mittel", a.hinweis[0], fertig=a.gemalt)
        video, akte = male_alle(werk, l, video, fps, a.seed, groesse, "neu", a.tiefe[0], fertig=a.gemalt, nur=a.effekt)
        kern.schreibe_video(p := ziel / f"aufgelegt-{'-'.join([*(x['effekt'] for x in akte), *['licht'] * a.licht])}-s{a.seed}.mp4", video, fps)
        return print(p)

    def zeig(name, nr, spalten, los):
        x = np.concatenate([kern.skaliere(s, groesse[1], groesse[0]) for s in spalten], 2)
        kern.schreibe_video(ziel / f"{name}.mp4", x, fps)
        Image.fromarray(np.concatenate([x[k] for k in np.linspace(1, len(x) - 1, 6).astype(int)])).save(ziel / f"{name}.png")
        print(f"{ziel / name}.png  {speicher.uhr() - los:.0f} s", flush=True)

    for ab in a.ab:
        for hinweis in a.hinweis if a.licht else []:
            los, nr = speicher.uhr(), zeitfenster(spaete(l, "licht"), len(video), fps)
            aus, akte = schein(werk, l, video, fps, a.seed, groesse, ab, hinweis, roh := [])
            zeig(f"licht-{ab}-h{hinweis:g}-s{a.seed}", nr, (video[nr], roh[0], aus[nr]), los)
            print(akte, flush=True)
        if a.licht:
            continue
        for e in spaete(l, "form"):
            if (a.effekt and e["id"] not in a.effekt) or (was := eingabe(l, e, len(video), fps, groesse, a.seed + e["bit"])) is None:
                continue
            nr, *rest = was
            for tiefe in a.tiefe:
                los = speicher.uhr()
                ebene = male(werk, *rest, groesse, a.seed + e["bit"], ab, tiefe, a.zwei)
                zeig(f"{e['id']}-{ab}{'-zwei' * a.zwei}-t{tiefe:g}-s{a.seed}", nr, (rest[1], ebene, lege_alle(l, video, fps, [(e, nr, ebene)])[nr]), los)


if __name__ == "__main__":
    main()
