"""Object masks of the engine become weights for the video model. NumPy only, so it can be tested without a model."""

import gzip
import json
import re
from pathlib import Path

import numpy as np

ZELLE = 32  # pixels per latent cell
TAKT = 8  # frames per latent time step, the first step stands for exactly one frame


def lade_masken(ordner, datei=None):
    ordner = Path(ordner)
    auftrag = json.loads((ordner / "auftrag.json").read_text())
    b, h = auftrag["groesse"]
    m = np.frombuffer(gzip.decompress((ordner / (datei or auftrag["masken"])).read_bytes()), np.uint8)
    return auftrag, m.reshape(auftrag["bilder"], h, b)


def auf_groesse(masken, hoehe, breite):
    """Nearest neighbour, because object numbers have no values in between."""
    _, h, b = masken.shape
    if (h, b) == (hoehe, breite):
        return masken
    if h * breite != b * hoehe:
        raise ValueError(f"Aspect ratio {breite}x{hoehe} does not match {b}x{h}, depth and masks would be shifted")
    y = ((np.arange(hoehe) + 0.5) * h / hoehe).astype(int)
    x = ((np.arange(breite) + 0.5) * b / breite).astype(int)
    return masken[:, y][:, :, x]


def rechtecke(masken, nummer):
    """Comparison path: the enclosing rectangle instead of the outline."""
    aus = np.zeros(masken.shape, bool)
    for i, bild in enumerate(masken == nummer):
        y, x = np.where(bild)
        if y.size:
            aus[i, y.min() : y.max() + 1, x.min() : x.max() + 1] = True
    return aus


def takt_von(n, F):
    """Frames per latent time step: 8 for LTX, 4 for Wan."""
    return (n - 1) // (F - 1) if F > 1 else TAKT


def deckung(maske, F, H, W):
    """Share of the object per latent cell, shape (F, H, W). In time the frame with the largest coverage counts."""
    n, h, b = maske.shape
    takt = takt_von(n, F)
    if n != (F - 1) * takt + 1:
        raise ValueError(f"{n} frames do not fit {F} latent steps")
    if h % H or b % W:
        raise ValueError(f"{b}x{h} does not fit {W}x{H} cells")
    flach = maske.reshape(n, H, h // H, W, b // W).mean(axis=(2, 4))
    aus = np.empty((F, H, W), np.float32)
    aus[0] = flach[0]
    if F > 1:
        aus[1:] = flach[1:].reshape(F - 1, takt, H, W).max(axis=1)
    return aus


def zeitfenster(von, bis, F, fps, takt=TAKT):
    """1 inside the window, 0 outside, for the middle of each latent step. At least one step stays open."""
    mitte = np.concatenate([[0.0], (np.arange(1, F) * takt - (takt - 1) / 2) / fps])
    halb = takt / 2 / fps
    offen = (mitte >= von - halb) & (mitte <= bis + halb)
    if not offen.any():
        offen[np.abs(mitte - (von + bis) / 2).argmin()] = True
    return offen.astype(np.float32)


def abzug(spalten, F, H, W, n_video, n_text, staerke=8.0, voll=0.25):
    """Additive mask (n_video, n_text) for the attention from image to text.

    spalten: list of (from, to, weight) with weight (F, H, W) in 0..1 or None for everywhere.
    From voll coverage the text applies without deduction. Appended cells (references) stay free.
    """
    if n_video < F * H * W:
        raise ValueError(f"{n_video} cells are fewer than {F}x{H}x{W}")
    aus = np.zeros((n_video, n_text), np.float32)
    ende = 0
    for von, bis, gewicht in spalten:
        if not 0 <= von < bis <= n_text or von < ende:
            raise ValueError(f"text range {von}..{bis} invalid")
        ende = bis
        if gewicht is not None:
            aus[: F * H * W, von:bis] = -staerke * (1 - np.clip(gewicht / voll, 0, 1)).reshape(-1, 1)
    return aus


EBENEN = {"vorn": "Close foreground, cropped by the frame", "mitte": "Middle ground", "hinten": "Background", "boden": "On the ground", "luft": "In the air", "leben": "Life going on in the background"}


def ausstattung(auftrag, woerter=160):
    """The set dressing per depth plane in sentences. If it is too long, each plane in turn loses its last piece."""
    d = {k: [t.strip().rstrip(".") for t in (auftrag.get("details") or {}).get(k, []) if t.strip()] for k in EBENEN}
    zahl = lambda: sum(len(t.split()) for l in d.values() for t in l)
    while zahl() > woerter:
        d[max(d, key=lambda k: sum(len(t.split()) for t in d[k]))].pop()
    return [f"{EBENEN[k]}: {', '.join(l)}." for k, l in d.items() if l]


KAMERA = "Raw documentary footage shot on a handheld 35mm film camera, available light, natural skin texture, slight motion blur, fine grain, imperfect framing, muted true-to-life colors."
LEER = re.compile(r"\b(photo-?realistic|hyper-?realistic|ultra-?detailed|cinematic|(action )?film still|8k|4k|masterpiece|3d render)\b[ ,.]*", re.I)


def fuers_video(auftrag, vorlage):
    """Text for the video model. Without a coloured reference Claude's text passes through word for word, only the casting is added to the look: the good clips had no appended camera sentence.
    With a reference, camera language applies instead of picture language, and the set dressing is dropped, because what has no shape the model sticks somewhere (bag on the belly, key without a hand)."""
    person = lambda o: ", ".join(t.strip().rstrip(".") for t in (o["look"], o.get("besetzung") or "") if t.strip())
    objekte = [{**o, "look": person(o), **({"details": []} if vorlage else {})} for o in auftrag["objekte"]]
    if not vorlage:
        return dict(auftrag, objekte=objekte)
    return dict(auftrag, objekte=objekte, details={}, **{"global": LEER.sub("", auftrag["global"]).strip(" ,.") + ". " + KAMERA})


HAUS = re.compile(r"^[^,.]*\b(house|building|fa[cç]ade|storefront|warehouse|skyscraper|tower block|apartment block|church)s?\b", re.I)


def fuer_oberflaeche(auftrag):
    """Like fuers_video with a reference, without sounds: Wan makes no sound and would read them as picture content."""
    a, still = fuers_video(auftrag, True), lambda l: [z for z in l if z.get("art") != "ton"]
    return dict(a, ablauf=still(a.get("ablauf", [])), objekte=[{**o, "zeitlich": still(o["zeitlich"])} for o in a["objekte"]])


def fuer_stufe(auftrag, stufe):
    """Only the texts and effects this stage gets by the scene's plan (src/szene/fahrplan.js). Place, look and light go to every stage. Runs without a plan stay as they are."""
    if not auftrag.get("fahrplan"):
        return auftrag
    hier = lambda l: [x for x in l if stufe in x["stufen"]]
    a = {k: v for k, v in auftrag.items() if k not in ("voll", "plan")}  # both also name what the stage should not know
    return dict(a, ablauf=hier(a["ablauf"]), effekte=hier(a["effekte"]), objekte=[{**o, "zeitlich": hier(o["zeitlich"])} for o in a["objekte"]])


def nach_gewicht(auftrag, masken):
    """Rank of a text piece (number, time) for a model with little room for text: people and exact things, actions, then by area in the frame, houses last."""
    flaeche = np.bincount(masken[:, ::4, ::4].reshape(-1), minlength=256)
    objekt = {o["nummer"]: o for o in auftrag["objekte"]}

    def rang(nummer, zeit):
        if nummer is None:  # sequence and effects
            return 1, True, 0
        o = objekt[nummer]
        haupt = bool(o.get("person")) or o["genau"] == "exakt"
        return (0 if haupt and zeit is None else 1 if zeit is not None else 3 if HAUS.search(o["look"]) else 2, not haupt, -int(flaeche[nummer]))

    return rang


def mensch_text(auftrag, o):
    """Text for the crop around a person: only them, their light, their skin. Bodily and sober, beauty words make puppets."""
    tun = [z["text"] for z in o["zeitlich"] if z["art"] == "handlung"]
    ort = LEER.sub("", auftrag["global"]).strip(" ,.")
    return " ".join(t.strip().rstrip(".") + "." for t in [f"Documentary close shot of {o['look']}", *tun, "Real skin with pores, uneven tone, flushed cheeks and a little sweat, fine loose hairs, no make-up, plain everyday person", ort] if t.strip())


def bausteine(auftrag, tausch=None):
    """Order of the text pieces: first global, then per object the look, then actions with time."""
    objekte = [dict(o) for o in auftrag["objekte"]]
    if tausch:
        a, b = (next(o for o in objekte if o["id"] == t) for t in tausch)
        a["look"], b["look"] = b["look"], a["look"]
        za, zb = ([z for z in o["zeitlich"] if z["art"] == "look"] for o in (a, b))
        a["zeitlich"], b["zeitlich"] = ([z for z in o["zeitlich"] if z["art"] != "look"] + neu for o, neu in ((a, zb), (b, za)))
    mit = lambda o: ", ".join([o["look"].rstrip("."), *(d.rstrip(".") for d in o.get("details", []))]) if o["look"] else ", ".join(o.get("details", []))
    stuecke = [(mit(o), o["nummer"], None) for o in objekte if mit(o)]
    stuecke += [(z["text"], o["nummer"], (z["von"], z["bis"])) for o in objekte for z in o["zeitlich"] if z["art"] != "ton"]
    ton = [z["text"] for o in objekte for z in o["zeitlich"] if z["art"] == "ton"]
    satz = lambda t: t.strip().rstrip(".") + "."
    return " ".join(satz(t) for t in [auftrag["global"], *ausstattung(auftrag), *ton] if t.strip()), [(satz(t), n, z) for t, n, z in stuecke]


def lade_effekte(ordner, auftrag):
    """Bit field per pixel of which effect applies there, or None."""
    if not auftrag.get("effektmasken"):
        return None
    b, h = auftrag["groesse"]
    return np.frombuffer(gzip.decompress((Path(ordner) / auftrag["effektmasken"]).read_bytes()), np.uint8).reshape(auftrag["bilder"], h, b)


def text_aus(auftrag, masken, von=0, nur=None, effekte=None, geordnet=False):
    """Head and pieces for the compute core. masken, effekte: the crop (n, h, w) that starts at frame von. nur: objects, else all visible ones. geordnet: most important first, see nach_gewicht."""
    kopf, stuecke = bausteine(auftrag)
    rang = nach_gewicht(auftrag, masken) if geordnet else lambda *_: ()
    fps, n, aus = auftrag["fps"], len(masken), []
    satz = lambda t: t.strip().rstrip(".") + "."
    drin = lambda z: z[1] * fps >= von and z[0] * fps <= von + n - 1
    fenster = lambda z, F: zeitfenster(z[0] - von / fps, z[1] - von / fps, F, fps, takt_von(n, F))[:, None, None]
    for a in auftrag.get("ablauf", []):
        if drin((a["von"], a["bis"])):
            aus.append((rang(None, None), satz(a["text"]), lambda F, H, W, z=(a["von"], a["bis"]): np.broadcast_to(fenster(z, F), (F, H, W))))
    for e in auftrag.get("effekte", []) if effekte is not None else []:
        feld = (effekte >> e["bit"]) & 1 > 0
        for s in e["stuecke"] if feld.any() else []:
            if s["text"] and drin((s["von"], s["bis"])):
                aus.append((rang(None, None), satz(s["text"]), lambda F, H, W, feld=feld, z=(s["von"], s["bis"]): deckung(auf_groesse(feld, H * ZELLE, W * ZELLE), F, H, W) * fenster(z, F)))
    ids = {o["nummer"]: o["id"] for o in auftrag["objekte"]}
    da = set(np.unique(masken))
    for text, nummer, zeit in stuecke:
        if nummer not in da or (nur and ids[nummer] not in nur):
            continue
        if zeit and (zeit[1] * fps < von or zeit[0] * fps > von + n - 1):
            continue

        def gewicht(F, H, W, nummer=nummer, zeit=zeit):
            g = deckung(auf_groesse(masken, H * ZELLE, W * ZELLE) == nummer, F, H, W)
            return g if zeit is None else g * fenster(zeit, F)

        aus.append((rang(nummer, zeit), text, gewicht))
    return kopf, [(text, g) for _, text, g in sorted(aus, key=lambda x: x[0])]


def mit_ort(auftrag, masken, tausch=None):
    """Cross-check without masks: the same text, plus in words where each object stands and where it goes."""
    kopf, stuecke = bausteine(auftrag, tausch)
    b = masken.shape[2]

    def seite(bild, nummer):
        x = np.where(bild == nummer)[1]
        return None if x.size < 20 else min(4, int(x.mean() / b * 5))

    platz = ["on the far left side", "on the left side", "in the center", "on the right side", "on the far right side"]
    aus, gesagt = [kopf], set()
    for text, nummer, zeit in stuecke:
        orte = [s for s in (seite(m, nummer) for m in masken) if s is not None]
        if zeit is None and orte and nummer not in gesagt:
            gesagt.add(nummer)
            a, z, weit = orte[0], orte[-1], max(orte, key=lambda s: abs(s - orte[0]))
            zurueck = abs(weit - a) > 1 and abs(weit - z) > 1  # runs away and comes back
            halte = [a, weit, z] if zurueck else [a, z] if a != z else [a]
            text = text.rstrip(".") + (f" {platz[a]} of the frame." if len(halte) == 1 else f" starts {platz[a]} of the frame, then is " + ", then ".join(platz[s] for s in halte[1:]) + ".")
        aus.append(text)
    return " ".join(aus)


def lockern(streng, F, H, W, schwelle=0.1):
    """Weight of the depth per cell. Already a tenth of loose area loosens the whole cell, else the edge would keep the shape fixed."""
    return 1 - np.clip(deckung(1 - streng, F, H, W) / schwelle, 0, 1)


def strenge(masken, auftrag, stufen=None):
    """How firmly the 3D picture applies, per pixel: exact fully, guided less, free hardly. Shape (1, 1, F, H, W)."""
    stufen = stufen or {"exakt": 1.0, "gefuehrt": 0.85, "frei": 0.45, "rest": 0.7}
    tafel = np.full(256, stufen["rest"], np.float32)
    for o in auftrag["objekte"]:
        tafel[o["nummer"]] = stufen[o["genau"]]
    return tafel[masken][None, None]
