"""Acceptance check: does the finished video show what the engine prescribes, and nothing else? Compares with its own models, the GPU stays free.

Usage: .venv-video/bin/python python/abnahme.py <run> [video.mp4] [--json file] [--bogen file.png]

Finds: people without a shape in the engine, missing people, wrong or lost limbs, extra hands, things nobody
built, missing things, popping in and out, jumps, drifting colours, motion too sluggish or too hasty, surfaces and figures that still look like 3D.
Severity: 3 must be redone, 2 look at it, 1 minor. Exit 0 without severity 3, else 4.
"""

import argparse
import json
from pathlib import Path

import numpy as np

import fluss
import kern
import kette
import lauf as laeufe

RASTER = 192  # width of the grid on which the comparison is made
JE_SEKUNDE = 12
SP_S, SP_Z = 8, 5  # fields in which reference and video are compared
# things whose invention or loss stands out. Generic terms like "structure" say nothing.
DINGE = set("car automobile truck bus van bicycle motorcycle train tram boat ship airplane people crowd dog cat bird horse lamppost street_sign sign flag umbrella bench chair table window door arch stairs bridge tower fountain statue fence shrub tree building house skyscraper church shelf book screen clock basket box barrel bottle flower backpack balcony awning kiosk tent".split())
SICHER = 0.3  # from here on a detected point counts
GELENKE = {"nase", "hals", *(f"{g}_{s}" for g in ("schulter", "ellbogen", "hand", "huefte", "knie", "fuss") for s in "lr")}  # what augen.py knows about a body


# ---------- Computing without a model ----------


def gebiete(maske):
    """Connected areas, largest first: list of boolean masks."""
    h, b = maske.shape
    nr = np.where(maske, np.arange(1, h * b + 1).reshape(h, b), 0)
    while True:
        p = np.pad(nr, 1)
        neu = np.where(maske, np.max([p[1:-1, 1:-1], p[:-2, 1:-1], p[2:, 1:-1], p[1:-1, :-2], p[1:-1, 2:]], 0), 0)
        if (neu == nr).all():
            break
        nr = neu
    n, z = np.unique(nr[nr > 0], return_counts=True)
    return [nr == n[i] for i in np.argsort(-z)]


def umriss(m):
    """Box of a mask as fractions [left, top, width, height]."""
    y, x = np.where(m)
    h, b = m.shape
    return [x.min() / b, y.min() / h, (x.max() + 1 - x.min()) / b, (y.max() + 1 - y.min()) / h]


def weite(m, r):
    for _ in range(r):
        p = np.pad(m, 1)
        m = p[1:-1, 1:-1] | p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]
    return m


def enge(m, r):
    for _ in range(r):
        p = np.pad(m, 1, constant_values=True)
        m = p[1:-1, 1:-1] & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
    return m


def deckt(a, b):
    """Intersection over union of two boxes."""
    x, y = max(a[0], b[0]), max(a[1], b[1])
    s = max(0, min(a[0] + a[2], b[0] + b[2]) - x) * max(0, min(a[1] + a[3], b[1] + b[3]) - y)
    return s / (a[2] * a[3] + b[2] * b[3] - s + 1e-9)


def kleiner(x, h, b):
    """Downscale by averaging."""
    from PIL import Image

    return np.asarray(Image.fromarray(np.ascontiguousarray(x)).resize((b, h), Image.Resampling.BOX))


def streuung(y, r=4):
    """Local variation, relative to the brightness there."""

    def mittel(a):
        for achse in (0, 1):
            n = a.shape[achse]
            s = np.cumsum(np.pad(a, [(r + 1, r) if i == achse else (0, 0) for i in (0, 1)], "edge"), achse, dtype=np.float64)
            a = (np.take(s, range(2 * r + 1, n + 2 * r + 1), achse) - np.take(s, range(n), achse)) / (2 * r + 1)
        return a

    m = mittel(y)
    return np.sqrt(np.maximum(mittel(y * y) - m * m, 0)) / np.maximum(m, 12)


def kanten(x, breit=384):
    """Where are the edges? Computed on brightness ratios, so a different exposure changes nothing."""
    y = np.log1p(kleiner(x, round(breit * x.shape[0] / x.shape[1]), breit).astype(np.float32).mean(-1)) * 40
    k = np.hypot(*np.gradient(y))
    for achse in (0, 1):
        k = np.lib.stride_tricks.sliding_window_view(np.pad(k, [(2, 2) if i == achse else (0, 0) for i in (0, 1)], "edge"), 5, achse).mean(-1)
    return k


def davor(x, breit):
    """How far does something stand out from its surroundings, row by row? Floor and walls are smooth per row and drop out."""
    r = breit // 2
    fenster = lambda a, rand: np.lib.stride_tricks.sliding_window_view(np.pad(a, ((0, 0), (r, r)), constant_values=rand), 2 * r + 1, 1)
    return x - np.minimum(x, fenster(fenster(x, np.inf).min(-1), -np.inf).max(-1))


def strecken(da, luecke):
    """Connected time spans [from, to] in samples, short gaps count too."""
    aus = []
    for i in np.flatnonzero(da):
        if aus and i - aus[-1][1] <= luecke + 1:
            aus[-1][1] = i
        else:
            aus.append([i, i])
    return aus


def spuren(funde, luecke=3):
    """Joins findings per sample into tracks. funde: per sample a list of (box, value). Returns per track {sample: (box, value)}."""
    aus = []
    for i, liste in enumerate(funde):
        frei = [s for s in aus if i - max(s) <= luecke]
        for k, w in liste:
            best = max(frei, key=lambda s: deckt(s[max(s)][0], k), default=None)
            if best is not None and deckt(best[max(best)][0], k) > 0.15:
                best[i] = (k, w)
                frei.remove(best)
            else:
                aus.append({i: (k, w)})
    return aus


# ---------- Check ----------


class Abnahme:
    def __init__(self, ordner, video, augen):
        self.ordner = Path(ordner)
        l = laeufe.sicht(laeufe.oeffne(ordner), video)  # checked against what the stages of this video were supposed to paint
        self.auftrag, masken = l.auftrag, l.masken
        self.vorlage = None if kette.aus_rauschen(laeufe.akte_von(video).get("profil")) else l.datei("rohfarbe")
        bilder, fps = kern.lies_video(video)
        self.video, self.fps_video, self.dauer = Path(video), fps, (len(masken) - 1) / self.auftrag["fps"]
        n = len(bilder)
        schritt = max(1, round(fps / JE_SEKUNDE))
        self.wahl = np.arange(0, n, schritt)
        self.t = self.wahl / fps
        self.bei = np.clip(np.rint(self.t * self.auftrag["fps"]), 0, len(masken) - 1).astype(int)
        self.takt = float(self.t[1]) if len(self.t) > 1 else 1
        self.H, self.B = round(RASTER * bilder.shape[1] / bilder.shape[2]), RASTER
        self.alle, self.bilder = bilder, bilder[self.wahl]
        zeilen, spalten = ((np.arange(n) * s / n).astype(int) for n, s in zip((self.H, self.B), masken.shape[1:]))
        self.masken = masken[self.bei][:, zeilen][:, :, spalten]
        effekt, licht = l.im_video, sum(1 << e["bit"] for e in self.auftrag.get("effekte", []) if e["art"] == "licht")
        klein = lambda x: np.zeros_like(self.masken, bool) if effekt is None else np.stack([kleiner((e > 0).astype(np.uint8) * 255, self.H, self.B) > 40 for e in x[self.bei]])
        self.effekt, self.wolke = klein(effekt), klein(None if effekt is None else effekt & (255 - licht))  # light changes brightness and colour but hides nothing
        self.soll = np.stack([kleiner(x, self.H, self.B) for x in l.tiefe[self.bei]]).astype(np.float32) / 255
        self.sicht = [augen.bild(x) for x in self.bilder]
        self.ist = np.stack([kleiner(s["tiefe"], self.H, self.B) for s in self.sicht])
        self.objekte = {o["nummer"]: o for o in self.auftrag["objekte"]}
        figuren = self.figuren()
        self.personen = [n for n, o in self.objekte.items() if o.get("person") or o["id"] in figuren]
        self.augen, self.befunde, self.zahlen, self.schnell = augen, [], {}, []

    def figuren(self):
        """Older runs mark figures only in the scene."""
        d = self.ordner / "szene.json"
        alle = json.loads(d.read_text()).get("objekte", {}) if d.exists() else {}
        alle = alle.items() if isinstance(alle, dict) else [(o.get("id"), o) for o in alle]
        return {k for k, o in alle if any(str(o.get(f, "")).startswith(("skelett", "person.")) for f in ("art", "form", "typ"))}

    def melde(self, art, schwere, i, j, ort, text, objekt=None):
        self.befunde.append({"art": art, "schwere": schwere, "von": round(float(self.t[i]), 2), "bis": round(float(self.t[j]), 2), "ort": ort and [round(float(x), 3) for x in ort], **({"objekt": objekt} if objekt else {}), "text": text})

    def lange(self, sekunden):
        return max(1, round(sekunden / self.takt))

    def wechsel(self, spur):
        """Does something come or go in mid-frame and mid-time? Filmed for real that would be impossible."""
        innen = lambda a: 2 < a < len(self.t) - 3 and spur[a][0][0] > 0.04 and sum(spur[a][0][::2]) < 0.96
        return "".join(t for a, t in ((min(spur), ", appears in the middle of the frame"), (max(spur), ", disappears in the middle of the frame")) if innen(a))

    # ----- People -----

    def menschen(self):
        fremd, gesehen = [], {n: np.zeros(len(self.t), bool) for n in self.personen}
        self.haltung = {n: [None] * len(self.t) for n in self.personen}
        for i, s in enumerate(self.sicht):
            person = {n: self.masken[i] == n for n in self.personen}
            weit = {n: weite(m, max(4, round(0.12 * umriss(m)[3] * self.H))) for n, m in person.items() if m.any()}  # slightly offset is not foreign
            drin = lambda p, m: m[min(self.H - 1, max(0, int(p[1] * self.H))), min(self.B - 1, max(0, int(p[0] * self.B)))]
            rest = []
            for k in s["koerper"]:
                p = [x for x in k.values() if x[2] >= SICHER]
                if len(p) < 4:
                    continue
                werte = {n: np.mean([drin(x, m) for x in p]) for n, m in weit.items()}
                n = max(werte, key=werte.get, default=None)
                if n is not None and werte[n] > 0.45:
                    alt = self.haltung[n][i]
                    if alt is None or sum(x[2] for x in k.values()) > sum(x[2] for x in alt.values()):
                        self.haltung[n][i] = k
                    gesehen[n][i] = True
                elif max(werte.values(), default=0) < 0.25:
                    x, y = [v[0] for v in p], [v[1] for v in p]
                    rest.append(([min(x), min(y), max(x) - min(x), max(y) - min(y)], float(np.mean([v[2] for v in p]))))
            for x, y, b, h, c in s["leute"]:
                k = [max(0, x), max(0, y), min(b, 1), min(h, 1)]
                f = np.zeros((self.H, self.B), bool)
                f[int(k[1] * self.H) : int((k[1] + k[3]) * self.H) + 1, int(k[0] * self.B) : int((k[0] + k[2]) * self.B) + 1] = True
                da = [n for n, m in person.items() if m.any() and (m & f).sum() > 0.5 * min(m.sum(), 0.35 * f.sum())]
                for n in da:
                    gesehen[n][i] = True
                if not da and c >= 0.5 and not any(deckt(k, r[0]) > 0.2 for r in rest):
                    rest.append((k, c))
            fremd.append(rest)
        for s in spuren(fremd):
            if len(s) < self.lange(0.25):
                continue
            i, j = min(s), max(s)
            hoch = max(k[3] for k, _ in s.values())
            k = s[sorted(s)[len(s) // 2]][0]
            self.melde("mensch_zuviel", 3 if hoch > 0.25 else 2 if hoch > 0.1 else 1, i, j, k, f"a person the engine does not know, up to {hoch:.0%} of frame height{self.wechsel(s)}")
        for n in self.personen:
            hoch = np.array([umriss(m)[3] if (m := self.masken[i] == n).sum() > 40 else 0 for i in range(len(self.t))])
            for i, j in strecken((hoch > 0.2) & ~gesehen[n], 1):
                if j - i + 1 >= self.lange(0.35):
                    m = self.masken[(i + j) // 2] == n
                    self.melde("mensch_fehlt", 3 if j - i + 1 >= self.lange(0.8) else 2, i, j, umriss(m) if m.any() else [0, 0, 1, 1], "A person should be here, none can be made out", self.objekte[n]["id"])
        self.zahlen["menschen"] = {self.objekte[n]["id"]: round(float(g[[(self.masken[i] == n).sum() > 40 for i in range(len(g))]].mean()), 2) if any((self.masken[i] == n).sum() > 40 for i in range(len(g))) else None for n, g in gesehen.items()}

    def glieder(self):
        """With gelenke.json against the engine, else only what is inconsistent in itself."""
        d = self.ordner / self.auftrag.get("gelenke", "gelenke.json")
        soll = json.loads(d.read_text())["objekte"] if d.exists() else {}
        for n in self.personen:
            name = self.objekte[n]["id"]
            hoch = np.array([umriss(m)[3] if (m := self.masken[i] == n).any() else 0 for i in range(len(self.t))])
            if name in soll:
                g = soll[name]
                p = np.array([g["bilder"][k] for k in self.bei], float)  # (sample, joint, 3)
                gross = np.nanmax(p[..., 1], 1) - np.nanmin(p[..., 1], 1)
                abstand = {}
                for q, gelenk in enumerate(g["namen"]):
                    if gelenk not in GELENKE:
                        continue
                    drin = (p[:, q, 2] > 0.5) & (p[:, q, :2] > 0.02).all(1) & (p[:, q, :2] < 0.98).all(1) & (gross > 0.25)
                    da = np.array([bool(h and gelenk in h and h[gelenk][2] >= SICHER) for h in self.haltung[n]])
                    ab = np.array([np.hypot((h[gelenk][0] - p[i, q, 0]) * self.B / self.H, h[gelenk][1] - p[i, q, 1]) / gross[i] if ok else np.nan for i, (h, ok) in enumerate(zip(self.haltung[n], da))])
                    abstand[gelenk] = ab
                    teil, _, seite = gelenk.partition("_")
                    wort = ({"l": "left ", "r": "right "}.get(seite, "") + {"nase": "nose", "hals": "neck", "schulter": "shoulder", "ellbogen": "elbow", "hand": "hand", "huefte": "hip", "knie": "knee", "fuss": "foot"}[teil]).capitalize()
                    hier = lambda i: [p[i, q, 0] - 0.06, p[i, q, 1] - 0.08, 0.12, 0.16]
                    if gelenk != "nase":
                        for i, j in strecken(drin & ~da & np.array([h is not None for h in self.haltung[n]]), 1):
                            if j - i + 1 >= self.lange(0.4):
                                self.melde("glied_fehlt", 3 if j - i + 1 >= self.lange(0.8) else 2, i, j, hier((i + j) // 2), f"{wort} cannot be made out", name)
                    for i, j in strecken(drin & da & (np.nan_to_num(ab) > 0.16), 1):
                        if j - i + 1 >= self.lange(0.25):
                            self.melde("glied_falsch", 3 if np.nanmax(ab[i : j + 1]) > 0.28 else 2, i, j, hier((i + j) // 2), f"{wort} is off by {np.nanmedian(ab[i:j + 1]):.0%} of body height", name)
                alle = np.concatenate(list(abstand.values()))
                self.zahlen.setdefault("haltung_abweichung", {})[name] = round(float(np.nanmedian(alle)), 3) if np.isfinite(alle).any() else None
                continue
            unten = np.array([(m := self.masken[i] == n).any() and umriss(m)[1] + umriss(m)[3] < 0.97 and hoch[i] > 0.4 for i in range(len(self.t))])
            beine = np.array([bool(h) and max([h[k][2] for k in ("knie_l", "knie_r", "fuss_l", "fuss_r") if k in h], default=0) >= SICHER for h in self.haltung[n]])
            for i, j in strecken(unten & ~beine & np.array([h is not None for h in self.haltung[n]]), 1):
                if j - i + 1 >= self.lange(0.4):
                    k = umriss(self.masken[(i + j) // 2] == n)
                    self.melde("glied_fehlt", 3 if j - i + 1 >= self.lange(0.8) else 2, i, j, [k[0], k[1] + k[3] / 2, k[2], k[3] / 2], "legs cannot be made out", name)

    def aufgeloest(self):
        """The engine knows where every limb is: the same colour must stay there. On fast swings it falls apart first."""
        d, vorlage = self.ordner / "gelenke.json", next((p for p in (self.vorlage, self.ordner / "clay.mp4") if p and p.exists()), None)
        if not d.exists() or vorlage is None:
            return
        roh, n = kern.lies_video(vorlage)[0], len(self.alle)
        bei = np.clip(np.rint(np.arange(n) / self.fps_video * self.auftrag["fps"]), 0, len(roh) - 1).astype(int)
        gewicht = np.array([[0.18, 0.35, 0.07], [-0.25, -0.5, 0.75], [0.75, -0.63, -0.12]], np.float32)  # brightness counts less than colour

        def fleck(x, p, r):
            h, b = x.shape[:2]
            cx, cy, r = int(p[0] * b), int(p[1] * h), max(1, int(r * h))
            return gewicht @ x[cy - r : cy + r + 1, cx - r : cx + r + 1].reshape(-1, 3).mean(0) if r <= cx < b - r and r <= cy < h - r else np.full(3, np.nan)

        weg = lambda f: np.linalg.norm(f - np.nanmedian(f, 0), axis=1)
        for name, o in json.loads(d.read_text())["objekte"].items():
            p, namen = np.array([o["bilder"][k] for k in bei], float)[..., :2], o["namen"]
            hoch = float(np.median(np.ptp(p[..., 1], 1)))
            if hoch < 0.25:
                continue
            for seite, wort in (("l", "left"), ("r", "right")):
                for a, z, teile, glied in (("ellbogen", "hand", (0.5, 1), "arm"), ("knie", "fuss", (0.4, 0.75), "leg")):
                    a, z = p[:, namen.index(f"{a}_{seite}")], p[:, namen.index(f"{z}_{seite}")]
                    tempo = np.hypot(*(np.gradient(z, axis=0) * self.fps_video * [1, self.H / self.B]).T)
                    i = int(np.argmax(np.where(((z > 0.05) & (z < 0.95)).all(1), tempo, -1)))
                    self.schnell.append((float(tempo[i]), i, [z[i, 0] - 0.35 * hoch * self.H / self.B / 2, z[i, 1] - 0.35 * hoch / 2, 0.35 * hoch * self.H / self.B, 0.35 * hoch], f"{wort} {glied}", name))
                    schlecht = np.zeros(n, bool)
                    for q in teile:
                        punkt = a * (1 - q) + z * q
                        video, engine = (weg(np.array([fleck(x[i], punkt[i], 0.012 * hoch) for i in range(n)])) for x in (self.alle, roh[bei]))
                        with np.errstate(invalid="ignore"):  # unchanged in the engine, far from the usual in the video
                            schlecht |= (video > 4 * max(8, 1.4826 * np.nanmedian(video))) & (engine < 0.35 * video)
                    for i, j in strecken(schlecht, 1):
                        lang, m = (j - i + 1) / self.fps_video, (i + j) // 2
                        kasten = [*(np.minimum(a[m], z[m]) - 0.03), *(np.abs(a[m] - z[m]) + 0.06)]
                        self.befunde.append({"art": "glied_aufgeloest", "schwere": 3 if lang > 0.6 else 2, "von": round(i / self.fps_video, 2), "bis": round(j / self.fps_video, 2), "ort": [round(float(x), 3) for x in kasten], "objekt": name, "text": f"{wort} {glied} falls apart or has the wrong colour"})

    def haende(self):
        """Every hand belongs to the body with the nearest wrist. There are no more than two per body."""
        funde = []
        for s in self.sicht:
            gelenke = [(c, np.array([k[g][:2] for g in ("hand_l", "hand_r") if g in k and k[g][2] >= SICHER])) for c, k in enumerate(s["koerper"])]
            je = {}
            for h in s["haende"]:
                p = np.array([x[:2] for x in h["punkte"].values() if x[2] >= SICHER])
                if len(p) < 8:
                    continue
                weg = {c: float(np.abs(g - p.mean(0)).sum(1).min()) for c, g in gelenke if len(g)}
                c = min(weg, key=weg.get, default=None)
                if c is not None and weg[c] < 0.25:
                    je.setdefault(c, []).append([*p.min(0), *np.ptp(p, 0)])
            funde.append([(k[0], len(k)) for k in je.values() if len(k) > 2])
        for s in spuren(funde, 1):
            if len(s) >= self.lange(0.2):
                self.melde("hand_zuviel", 3, min(s), max(s), s[min(s)][0], f"{max(z for _, z in s.values())} hands on one body")

    # ----- Room -----

    def raum(self):
        """Which shapes are in the video, which in the engine? Compares what stands out from its surroundings, not the distance itself."""
        breit = round(self.B * 0.45)
        soll, ist = (np.stack([davor(x, breit) for x in a]) for a in (self.soll, self.ist))
        fest = soll > 0.05
        # the model only estimates up to scale, the built things supply that
        mass = [np.median(ist[i][m] / soll[i][m]) for i in range(len(self.t)) if (m := enge(fest[i], 1)).sum() > 60]
        umfang = float(np.median([np.ptp(np.percentile(x, [2, 98])) for x in self.ist]))
        ist = ist / (np.median(mass) if mass and np.median(mass) > 0.1 * umfang else umfang)
        frei = self.wolke | np.isin(self.masken, [n for n, o in self.objekte.items() if o["genau"] == "frei"])
        leer = self.soll < 0.01
        # where the engine itself has something there, nothing is surplus: there the scale of the estimated depth varies from frame to frame
        zuviel = (ist > 0.1) & ~frei & ~np.stack([weite(x > 0.02, 6) for x in soll])
        self.zahlen["erfunden"] = round(float(zuviel.mean()), 3)  # share of the picture area with shapes that nobody built
        self.zahlen["leer"] = round(float(leer.mean()), 3)  # share in which the engine prescribes nothing at all
        funde = [[(umriss(g), (float(g.mean()), float(l[g].mean()))) for g in gebiete(enge(z, 1))[:12] if g.mean() > 0.003] for z, l in zip(zuviel, leer)]
        for s in spuren(funde):
            if len(s) < self.lange(0.4):
                continue
            i, j, mitte = min(s), max(s), s[sorted(s)[len(s) // 2]][0]
            flaeche, leere = max(w[0] for _, w in s.values()), np.median([w[1] for _, w in s.values()]) > 0.5
            if any(b["art"] == "mensch_zuviel" and deckt(b["ort"], mitte) > 0.2 and b["von"] <= self.t[j] and b["bis"] >= self.t[i] for b in self.befunde):
                continue
            if leere:  # computing again does not help here, the scene is empty at this spot
                self.melde("welt_fehlt", 2 if flaeche > 0.015 else 1, i, j, mitte, f"The engine shows nothing here, the model invents {flaeche:.0%} of the frame: fill the scene")
            else:
                self.melde("ding_zuviel", 3 if flaeche > 0.06 else 2 if flaeche > 0.015 else 1, i, j, mitte, f"a shape nobody built, {flaeche:.0%} of the frame{self.wechsel(s)}")
        for n, o in self.objekte.items():
            if o["genau"] == "frei":
                continue
            wert = np.full(len(self.t), np.nan)
            for i in range(len(self.t)):
                m = enge((self.masken[i] == n) & fest[i], 1)
                if m.sum() > 25 and self.wolke[i][m].mean() < 0.3:  # nothing can be seen behind smoke
                    wert[i] = np.median(ist[i][m]) / np.median(soll[i][m])
            if np.isfinite(wert).any():
                self.zahlen.setdefault("form_da", {})[o["id"]] = round(float(np.nanmedian(wert)), 2)
            for i, j in strecken(np.nan_to_num(wert, nan=1) < 0.25, 1):
                if j - i + 1 >= self.lange(0.5):
                    m = self.masken[(i + j) // 2] == n
                    self.melde("ding_fehlt", 3 if o.get("muss") or o["genau"] == "exakt" else 2, i, j, umriss(m) if m.any() else [0, 0, 1, 1], "Built, but not there as a shape in the video", o["id"])

    # ----- Time -----

    def zeit(self):
        klein_ = np.stack([kleiner(x, self.H, self.B) for x in self.bilder]).astype(np.float32)
        lab = klein_ @ np.array([[0.299, -0.169, 0.5], [0.587, -0.331, -0.419], [0.114, 0.5, -0.081]], np.float32)
        hell = klein_ @ np.array([0.299, 0.587, 0.114], np.float32)
        for n in self.personen:
            w = np.array([np.percentile(hell[i][m], 75) if (m := self.masken[i] == n).sum() > 60 else np.nan for i in range(len(self.t))])
            if np.isfinite(w).any():
                self.zahlen.setdefault("helligkeit", {})[self.objekte[n]["id"]] = round(float(np.nanmedian(w)))
            for i, j in strecken(np.nan_to_num(w, nan=255) < 38, 1):
                if j - i + 1 >= self.lange(0.5):
                    self.melde("unlesbar", 2, i, j, umriss(self.masken[(i + j) // 2] == n) if (self.masken[(i + j) // 2] == n).any() else None, "Figure sinks into the dark", self.objekte[n]["id"])
        # colour per thing, first against last third, light factored out
        for n, o in self.objekte.items():
            werte = [(i, np.median(lab[i][m], 0)) for i in range(len(self.t)) if (m := enge(self.masken[i] == n, 1)).sum() > 30]
            if len(werte) < 9:
                continue
            a, z = (np.median([w for _, w in werte[s]], 0) for s in (slice(0, len(werte) // 3), slice(-(len(werte) // 3), None)))
            weg = float(np.hypot(*(a - z)[1:]))
            self.zahlen.setdefault("farbe_weg", {})[o["id"]] = round(weg, 1)
            if weg > 22:
                self.melde("farbe_wandert", 3 if weg > 40 else 2, werte[0][0], werte[-1][0], umriss(self.masken[werte[-1][0]] == n), f"Colour changes over the course of the shot (distance {weg:.0f})", o["id"])

    def echt(self):
        """Does the engine still show through? Smooth surfaces and puppets are seen at once, even when all else is right."""
        hoch = round(768 * self.bilder.shape[1] / self.bilder.shape[2])
        hell = lambda x: kleiner(x, hoch, 768) @ np.array([0.299, 0.587, 0.114], np.float32)
        glatt, mensch = [], {n: [] for n in self.personen}
        proben = range(self.lange(0.3), len(self.t), max(1, len(self.t) // 6))
        for i in proben:
            gebaut = kleiner(((self.soll[i] > 0.01) & (self.masken[i] == 0) & ~self.wolke[i]).astype(np.uint8) * 255, hoch, 768) > 250
            if gebaut.mean() > 0.05:
                glatt.append(float((streuung(hell(self.bilder[i]))[gebaut] < 0.005).mean()))
            for n in self.personen:
                m = self.masken[i] == n
                if m.any() and (k := umriss(m))[3] > 0.3:
                    h, b = self.bilder.shape[1:3]
                    l, o, r, u = (int(max(0, k[0] - 0.02) * b), int(max(0, k[1] - 0.04) * h), int((k[0] + k[2] + 0.02) * b), int((k[1] + k[3] + 0.04) * h))
                    mensch[n].append(self.augen.etiketten(self.bilder[i][o:u, l:r]).get("adult", 0))
        if len(glatt) > 1:
            q = float(np.median(glatt))
            self.zahlen["glatt"] = round(q, 2)
            if q > 0.4:
                self.melde("wie_render", 3 if q > 0.8 else 2, 0, len(self.t) - 1, None, f"{q:.0%} of the built surfaces are smooth as in a 3D render: " + ("write material and age of the surfaces into the texts, or use another seed" if self.vorlage is None else "more texture in the raw colour or more noise in stage 1"))
        for n, w in mensch.items():
            if len(w) > 1:
                self.zahlen.setdefault("mensch_echt", {})[self.objekte[n]["id"]] = round(float(np.median(w)), 2)
                if np.median(w) < 0.25:
                    self.melde("puppe", 2, 0, len(self.t) - 1, umriss(self.masken[proben[1]] == n) if (self.masken[proben[1]] == n).any() else None, "Figure looks like a puppet", self.objekte[n]["id"])

    def bewegung(self):
        """Does the motion arrive at the engine's speed? Does the picture jump or stand still anywhere?"""
        breite = self.alle.shape[2]
        eng, takt = fluss.engine(self.ordner), self.auftrag["fps"] / self.fps_video
        werte, reste, wege, pumpt = {}, [], [], []
        grau, (y, x) = np.stack([kleiner(b, self.H, self.B) for b in self.alle]).astype(np.float32).mean(-1), np.mgrid[: self.H, : self.B]
        for i, f in enumerate(self.augen.fluesse(self.alle)):
            k = min(len(self.t) - 1, round((i + 0.5) / self.fps_video / self.takt))
            f = kleiner2(f, self.H, self.B) / breite
            wege.append(float(np.hypot(f[..., 0], f[..., 1]).mean()))
            a, z = grau[i], grau[i + 1]
            geschoben = a[np.clip(np.rint(y - f[..., 1] * self.B), 0, self.H - 1).astype(int), np.clip(np.rint(x - f[..., 0] * self.B), 0, self.B - 1).astype(int)]
            unterschied = z - geschoben
            pumpt.append(float(np.median(unterschied)))
            reste.append(np.abs(unterschied - pumpt[-1]))
            if eng is None:
                continue
            soll = kleiner2(eng[min(len(eng) - 1, round((i + 0.5) * takt))], self.H, self.B) * takt
            for n in [0, *self.objekte]:
                m = enge((self.masken[k] == n) & (self.soll[k] > 0.01), 1)
                if m.sum() > (400 if n == 0 else 40):
                    s = np.median(soll[m], 0)
                    werte.setdefault(n, []).append((float(np.hypot(*s)) * self.fps_video, float(s @ np.median(f[m], 0) / (s @ s + 1e-12))))
        for n, w in werte.items():
            s, q = np.array(w).T
            da = s > 0.04  # picture widths per second, below this it is a standstill
            if da.sum() >= 4:
                name, q = "hintergrund" if n == 0 else self.objekte[n]["id"], float(np.median(q[da]))
                self.zahlen.setdefault("tempo", {})[name] = [round(float(s[da].mean()), 3), round(q, 2)]
                if (q < 0.7 or q > 1.4) and self.traegt(eng, n, q):
                    self.melde("tempo", 3 if q < 0.45 or q > 1.9 else 2, 0, len(self.t) - 1, None, f"Motion arrives at {q:.0%} of the prescribed speed", name)
        reste, wege = np.array(reste), np.array(wege)
        self.zahlen["bewegung"] = round(float(wege.mean() * self.fps_video), 3)  # picture widths per second over the whole picture
        ruck = np.abs(np.array(pumpt) - np.convolve(np.pad(pumpt, 2, "edge"), np.ones(5) / 5, "valid"))
        self.zahlen["flackern"] = round(float(np.percentile(ruck, 90)), 2)  # brightness levels per frame
        if self.zahlen["flackern"] > 1.2 and self.effekt.mean() < 0.02:
            self.melde("flackert", 3 if self.zahlen["flackern"] > 4 else 2, 0, len(self.t) - 1, None, f"Brightness pumps by {self.zahlen['flackern']:.1f} levels from frame to frame")
        je = np.percentile(reste, 60, (1, 2))  # a box flying past is not a jump: most of the picture has to move
        for i in range(len(je)):
            um = np.r_[je[max(0, i - 4) : i], je[i + 1 : i + 5]]
            bei = min(len(self.t) - 1, round((i + 1) / self.fps_video / self.takt))
            if self.effekt[max(0, bei - 2) : bei + 3].mean((1, 2)).max() > 0.02:  # a bang may jump
                continue
            if len(um) > 3 and je[i] > 2.5 * np.median(um) and je[i] - np.median(um) > 2:
                self.melde("sprung", 3, bei, bei, None, "The picture jumps")
            elif len(um) > 3 and wege[i] < 0.1 * np.median(np.r_[wege[max(0, i - 4) : i], wege[i + 1 : i + 5]]) and je[i] < 0.3 * np.median(um):
                self.melde("steht", 2, bei, bei, None, "Picture stands still for a moment")

    def welt(self):
        """Is the same world behind the figures as in the raw colour? A model that swaps it shows a different place in every shot."""
        if not self.vorlage:
            return
        roh, fps = kern.lies_video(self.vorlage)
        proben = np.linspace(2, len(self.alle) - 3, 5).astype(int)
        paare = [(self.alle[i], roh[min(len(roh) - 1, round(i / self.fps_video * fps))], min(len(self.t) - 1, round(i / self.fps_video / self.takt))) for i in proben]
        gleich, kraft = [], []
        for v, r, k in paare:
            a, z = kanten(v), kanten(r)
            hinten = ~weite(np.isin(self.masken[k], self.personen) | self.effekt[k], 4)
            hinten = kleiner(hinten.astype(np.uint8) * 255, *a.shape) > 200
            g, e = np.zeros((SP_Z, SP_S)), np.zeros((SP_Z, SP_S))
            for y in range(SP_Z):
                for x in range(SP_S):
                    f = np.s_[y * a.shape[0] // SP_Z : (y + 1) * a.shape[0] // SP_Z, x * a.shape[1] // SP_S : (x + 1) * a.shape[1] // SP_S]
                    m = hinten[f]
                    if m.mean() > 0.4:
                        p, q = a[f][m], z[f][m]
                        g[y, x], e[y, x] = np.corrcoef(p, q)[0, 1] if p.std() > 1e-3 and q.std() > 1e-3 else 0, max(p.mean(), q.mean())
            gleich.append(g)
            kraft.append(e)
        g, e = np.median(gleich, 0), np.median(kraft, 0)
        gilt = e > 5  # the model may redraw paving and plaster, not houses and things
        if gilt.sum() < 3:
            return
        treue = float((g * e)[gilt].sum() / e[gilt].sum())
        self.zahlen["welt_gleich"] = round(treue, 2)
        if treue < 0.6:
            y, x = np.where(gilt & (g < 0.45))
            ort = [x.min() / SP_S, y.min() / SP_Z, (x.max() + 1 - x.min()) / SP_S, (y.max() + 1 - y.min()) / SP_Z] if len(x) else None
            neu, weg = self.worte([(v, r) for v, r, _ in paare])
            worte = "".join(f", {t}: {', '.join(w)}" for t, w in (("neu", neu), ("weg", weg)) if w)
            self.melde("welt_anders", 3 if treue < 0.4 else 2, 0, len(self.t) - 1, ort, f"Background is not the one from the raw colour (match {treue:.0%}{worte})")

    def worte(self, paare):
        """Which things does Vision see only in the video, which only in the raw colour?"""
        summe = {}
        for v, r in paare[::2]:
            for y in (0, 0.25):
                for x in (0, 0.2, 0.4, 0.6):
                    teil = lambda b: b[int(y * len(b)) : int((y + 0.5) * len(b)), int(x * b.shape[1]) : int((x + 0.4) * b.shape[1])]
                    a, z = self.augen.etiketten(teil(v)), self.augen.etiketten(teil(r))
                    for w in DINGE & (a.keys() | z.keys()):
                        summe.setdefault(w, [[], []])
                        summe[w][0].append(a.get(w, 0))
                        summe[w][1].append(z.get(w, 0))
        hoch = {w: [np.sort(x)[-3:].mean() for x in p] for w, p in summe.items()}  # has to be seen in three crops
        return [sorted(w for w, h in hoch.items() if h[i] > 0.35 and h[1 - i] < 0.15)[:5] for i in (0, 1)]

    def gesichter(self):
        """A face must not drop out of the scene's light."""
        g = self.ordner / "gelenke.json"
        if not self.vorlage or not g.exists():
            return
        roh, fps = kern.lies_video(self.vorlage)
        gelenke = json.loads(g.read_text())["objekte"]
        hell = lambda b: b.astype(np.float32) @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        for name, o in gelenke.items():
            nase, hals, werte = o["namen"].index("nase"), o["namen"].index("hals"), []
            for i in range(0, len(self.alle), max(1, len(self.alle) // 10)):
                k = min(len(roh) - 1, round(i / self.fps_video * fps))
                p, q = np.array(o["bilder"][k][nase][:2]), np.array(o["bilder"][k][hals][:2])
                r = abs(p[1] - q[1]) * 0.45
                if r < 0.012 or not (0.02 < p[0] < 0.98 and 0.02 < p[1] < 0.98):
                    continue
                kasten = lambda h, b: np.s_[int(max(0, p[1] - r) * h) : int((p[1] + r) * h) + 1, int(max(0, p[0] * b - r * h)) : int(p[0] * b + r * h) + 1]
                h, b = self.alle.shape[1:3]
                if self.auftrag.get("fahrplan") and self.effekt[min(len(self.t) - 1, round(i / self.fps_video / self.takt))][kasten(self.H, self.B)].mean() > 0.2:
                    continue  # a planned flash may brighten a face, smoke may darken it
                f = kasten(h, b)
                v, z = hell(self.alle[i]), hell(kleiner(roh[k], h, b))
                werte.append(((np.percentile(v[f], 80) + 8) / (np.median(v) + 8)) / ((np.percentile(z[f], 80) + 8) / (np.median(z) + 8)))
            if len(werte) > 2:
                w = float(np.median(werte))
                self.zahlen.setdefault("gesicht_hell", {})[name] = round(w, 2)
                if w > 1.6 or w < 0.6:
                    self.melde("gesicht_licht", 3 if w > 2.2 else 2, 0, len(self.t) - 1, [p[0] - 0.05, p[1] - 0.08, 0.1, 0.16], f"Face is {w:.1f} times as bright against its surroundings as in the raw colour", name)

    def traegt(self, eng, n, q, breit=576):
        """Cross-check: does the measured speed really explain the next frame better than the prescribed one? A blurred wall with horizontal joints reveals neither."""
        from PIL import Image

        hoch, takt, rest = round(breit * self.alle.shape[1] / self.alle.shape[2]), self.auftrag["fps"] / self.fps_video, []
        y, x = np.mgrid[:hoch, :breit]
        gross = lambda f: np.asarray(Image.fromarray(f.astype(np.float32)).resize((breit, hoch)))
        for i in range(0, len(self.alle) - 1, max(1, len(self.alle) // 16)):
            k = min(len(self.t) - 1, round((i + 0.5) / self.fps_video / self.takt))
            m = gross(((self.masken[k] == n) & (self.soll[k] > 0.01)).astype(np.float32)) > 0.99
            if m.sum() < 200:
                continue
            a, z = (kleiner(b, hoch, breit).astype(np.float32).mean(-1) for b in self.alle[i : i + 2])
            w = [gross(eng[min(len(eng) - 1, round((i + 0.5) * takt))][..., c]) * takt * breit for c in (0, 1)]
            rest.append([np.abs(z - a[np.clip(np.rint(y - f * w[1]), 0, hoch - 1).astype(int), np.clip(np.rint(x - f * w[0]), 0, breit - 1).astype(int)])[m].mean() for f in (q, 1)])
        return bool(rest) and np.subtract(*np.mean(rest, 0) * [1, 0.85]) < 0

    def alles(self):
        for f in (self.menschen, self.glieder, self.aufgeloest, self.haende, self.raum, self.zeit, self.echt, self.welt, self.gesichter, self.bewegung):
            f()
        self.befunde = zusammen(self.befunde)
        return {"video": self.video.name, "bestanden": not any(b["schwere"] == 3 for b in self.befunde), "befunde": self.befunde, "zahlen": self.zahlen}

    def bogen(self, ziel, hoechstens=9):
        """The most conspicuous spots at full sharpness on one sheet, plus the fastest hands and feet: a video falls apart there first."""
        from PIL import Image, ImageDraw

        blatt = []
        stellen = [(round((f["von"] + f["bis"]) / 2 * self.fps_video), f["ort"], f"{nr + 1} {f['art']} S{f['schwere']} {f['von']}-{f['bis']} s {f.get('objekt', '')}") for nr, f in enumerate(self.befunde) if f["ort"]]
        flink = [(i, k, f"fastest spot {i / self.fps_video:.2f} s {wer} {glied}") for _, i, k, glied, wer in sorted(self.schnell, key=lambda x: -x[0])]
        frei = max(3, hoechstens - len(stellen)) if flink else 0
        for i, (l, o, b, h), titel in stellen[: hoechstens - frei] + flink[:frei]:
            x = Image.fromarray(self.alle[min(i, len(self.alle) - 1)])
            B, H = x.size
            seite = min(H, max(H * 0.25, 1.3 * max(b * B, h * H)))
            cx, cy = np.clip((l + b / 2) * B, seite / 2, B - seite / 2), np.clip((o + h / 2) * H, seite / 2, H - seite / 2)
            x = x.crop([int(cx - seite / 2), int(cy - seite / 2), int(cx + seite / 2), int(cy + seite / 2)]).resize((448, 448), Image.Resampling.LANCZOS)
            d = ImageDraw.Draw(x)
            d.rectangle([0, 0, 448, 18], fill="black")
            d.text((4, 3), titel, fill="white")
            blatt.append(np.asarray(x))
        if blatt:
            blatt += [np.zeros_like(blatt[0])] * (-len(blatt) % 3)
            Image.fromarray(np.concatenate([np.concatenate(blatt[i : i + 3], 1) for i in range(0, len(blatt), 3)], 0)).save(ziel)


def kleiner2(f, h, b):
    """Downscale a motion field."""
    return np.stack([kleiner(f[..., k].astype(np.float32), h, b) for k in (0, 1)], -1)


FOLGEN = {"mensch_fehlt": {"ding_fehlt", "tempo", "glied_fehlt", "glied_falsch", "glied_aufgeloest", "farbe_wandert"}, "ding_fehlt": {"tempo", "farbe_wandert"}}


def zusammen(befunde):
    """One cause, one report: follow-up errors drop out, the same on the same thing becomes one line."""
    weg = lambda b: any(b["art"] in FOLGEN.get(a["art"], ()) and a.get("objekt") == b.get("objekt") and a["von"] <= b["bis"] and b["von"] <= a["bis"] for a in befunde)
    aus = []
    for b in sorted((b for b in befunde if not weg(b)), key=lambda b: b["von"]):
        a = next((a for a in aus if a["art"] == b["art"] and a.get("objekt") == b.get("objekt") and b["von"] - a["bis"] < 0.5 and (b["art"] in ("steht", "sprung") or (a["text"] == b["text"] and "objekt" in b))), None)
        if a:
            a["bis"], a["schwere"] = max(a["bis"], b["bis"]), max(a["schwere"], b["schwere"])
        else:
            aus.append(dict(b))
    return sorted(aus, key=lambda b: (-b["schwere"], b["von"]))


def text(e, hoechstens=8):
    zeile = lambda b: f"{['', 'MINOR', 'LOOK', 'REDO'][b['schwere']]} {b['von']:.1f}-{b['bis']:.1f} s [{b.get('objekt', 'frame')}] {b['art']}: {b['text']}" + (f" (at {b['ort'][0] + b['ort'][2] / 2:.0%} from the left, {b['ort'][1] + b['ort'][3] / 2:.0%} from the top)" if b["ort"] else "")
    wichtig = [b for b in e["befunde"] if b["schwere"] > 1]
    rest = len(e["befunde"]) - min(len(wichtig), hoechstens)
    return "\n".join([f"acceptance check {e['video']}: {'passed' if e['bestanden'] else 'failed'}, invented shapes {e['zahlen']['erfunden']:.0%} of the frame, without engine guidance {e['zahlen']['leer']:.0%}", *map(zeile, wichtig[:hoechstens]), *([f"and {rest} smaller ones"] if rest else [])])


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("lauf", type=Path)
    a.add_argument("video", type=Path, nargs="?")
    a.add_argument("--json", type=Path)
    a.add_argument("--bogen", type=Path)
    a = a.parse_args()
    from augen import Augen
    from lauf import neuestes

    p = Abnahme(a.lauf, a.video or neuestes(a.lauf), Augen())
    e = p.alles()
    if a.json:
        a.json.write_text(json.dumps(e, ensure_ascii=False, indent=1) + "\n")
    if a.bogen:
        p.bogen(a.bogen)
    print(text(e))
    print(json.dumps(e["zahlen"], ensure_ascii=False))
    raise SystemExit(0 if e["bestanden"] else 4)


if __name__ == "__main__":
    main()
