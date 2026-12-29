"""Read run folders and store results."""

import json
import subprocess
import time
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

import kern
import licht
import regionen


DATEIEN = {"rohfarbe": "rohfarbe.mp4", "rohfarbe-scharf": "rohfarbe-scharf.mp4", "tiefe": "tiefe.mp4"}


@dataclass
class Lauf:
    ordner: Path
    auftrag: dict
    masken: np.ndarray
    tiefe: np.ndarray
    effekte: np.ndarray | None
    stufe: str | None = None  # for which stage of the chain it is cropped, see fuer
    ganz: "Lauf | None" = None  # the run the crop comes from
    sichten: dict = field(default_factory=dict, repr=False)

    def fuer(self, stufe):
        """The same run as one stage sees it: only its texts and effects. Whoever paints the base also gets colour, depth and outlines without what only a later stage paints. The scene assigns this (src/szene/fahrplan.js), without a plan every stage sees everything."""
        l = self.ganz or self
        if not l.auftrag.get("fahrplan"):
            return l
        if stufe not in l.sichten:
            a, ohne = regionen.fuer_stufe(l.auftrag, stufe), {} if stufe in ("effekte", "ton") else l.auftrag.get("ohne", {})
            da = next((s for s in l.sichten.values() if s.auftrag["ohne"] == ohne), None)  # the three stages of the base share one picture
            if da is None and ohne:
                da = Lauf(l.ordner, a, regionen.lade_masken(l.ordner, ohne["masken"])[1], kern.lies_video(l.ordner / ohne["tiefe"])[0][..., 0], None)
            da, bits = da or l, sum(1 << e["bit"] for e in a["effekte"])
            a = dict(a, ohne=ohne, masken=ohne.get("masken", a["masken"]))
            l.sichten[stufe] = Lauf(l.ordner, a, da.masken, da.tiefe, l.effekte & bits if bits and l.effekte is not None else None, stufe, l)
        return l.sichten[stufe]

    def datei(self, name):
        """Path of an engine picture as this stage may see it, or None."""
        p = self.ordner / ((self.stufe and self.auftrag["ohne"].get(name)) or DATEIEN[name])
        return p if p.is_file() else None

    @property
    def im_video(self):
        """Bit field of the effects that can really be seen in a video of this view."""
        if not self.stufe or self.ganz.effekte is None:
            return self.effekte
        return self.ganz.effekte & sum(1 << e["bit"] for e in self.ganz.auftrag["effekte"] if self.stufe in e["stufen"])

    @property
    def fehlt(self):
        """Effects of the scene that nobody paints in this view."""
        return [e["id"] for e in self.ganz.auftrag["effekte"] if self.stufe not in e["stufen"]] if self.stufe else []

    @property
    def vier(self):
        return self.auftrag, self.masken, self.tiefe, self.effekte

    @property
    def streng(self):
        """How firmly the depth applies per pixel. frei: not at all, there the video model invents the shape."""
        frei = [o["nummer"] for o in self.auftrag["objekte"] if o["genau"] == "frei"]
        return np.where(np.isin(self.masken, frei), 0.0, 1.0).astype(np.float32) if frei else None

    @property
    def farbe(self):
        """Coloured engine video as reference for the video model, or None."""
        p = self.datei("rohfarbe")
        return kern.lies_video(p)[0] if p else None

    @property
    def gesetzt(self):
        """What is only in the scene and not in the job: colours per object, under None puddles and steam. Empty without scene.json and in very old runs, where the objects are a list."""
        p = self.ordner / "szene.json"
        s = json.loads(p.read_text()) if p.is_file() else {}
        return {None: [s.get("pfuetzen"), s.get("dampf")]} | {i: [o.get("farbe"), o.get("haarfarbe")] for i, o in s["objekte"].items()} if isinstance(s.get("objekte"), dict) else {}

    @property
    def scharf(self):
        """Like farbe, but without motion blur, else farbe."""
        p = self.datei("rohfarbe-scharf")
        return kern.lies_video(p)[0] if p else self.farbe

    @property
    def figuren(self):
        """Where people and exact things are, per pixel."""
        return np.isin(self.masken, [o["nummer"] for o in self.auftrag["objekte"] if o.get("person") or o["genau"] == "exakt"])

    def effekttiefe(self, e):
        """(front, back) of an effect, each (n, h, w) in 0..1: 0 means it is not here, else near = 1. None in runs without their own depth."""
        if not e.get("tiefe"):
            return None
        datei = str(self.ordner / e["tiefe"])
        s = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", datei], check=True, capture_output=True, text=True).stdout)["streams"][0]
        roh = subprocess.run(["ffmpeg", "-v", "error", "-i", datei, "-f", "rawvideo", "-pix_fmt", "gray16le", "-"], check=True, capture_output=True).stdout
        x = np.frombuffer(roh, "<u2").reshape(-1, 2, s["height"] // 2, s["width"]).astype(np.float32) / 65535
        return x[:, 0], x[:, 1]

    def nummer(self, name):
        for o in self.auftrag["objekte"]:
            if o["id"] == name:
                return o["nummer"]
        raise SystemExit(f"Object {name} does not exist. Available: {', '.join(o['id'] for o in self.auftrag['objekte'])}")


def oeffne(ordner):
    ordner = Path(ordner)
    auftrag, masken = regionen.lade_masken(ordner)
    return Lauf(ordner, auftrag, masken, kern.lies_video(ordner / "tiefe.mp4")[0][..., 0], licht.felder(ordner, auftrag, regionen.lade_effekte(ordner, auftrag)))


def akte_von(video):
    try:
        return json.loads(Path(video).with_suffix(".json").read_text())
    except (OSError, ValueError):
        return {}


def sicht(l, video):
    """The run as the stages saw it from which this video comes. It is edited, checked and lit by that."""
    s = akte_von(video).get("sicht")
    return l.fuer(s) if s else l


def herkunft(video):
    """What a post-process inherits: a draft stays one, and computed without LTX stays computed without LTX. src/film/film.js and src/mcp.js read both."""
    akte = akte_von(video)
    halb = akte.get("vorlaeufig") or (akte.get("art") if akte.get("art") in ("entwurf", "umwelt") else None)
    return {n: w for n, w in (("profil", akte.get("profil")), ("vorlaeufig", halb)) if w}


def neuestes(ordner):
    """The newest video. A draft only if there is nothing finished, as in src/film/film.js."""
    v = sorted(Path(ordner).glob("video-*.mp4"), key=lambda p: ("vorlaeufig" not in herkunft(p), p.stat().st_mtime))
    if not v:
        raise SystemExit(f"No video-*.mp4 in {ordner}")
    return v[-1]


def ohne_licht(video):
    """The version before the light pass. Editing is done on it, else the light would come twice."""
    roh = video.with_name(video.name.replace("video-", "ohne-licht-", 1))
    return roh if roh.exists() else video


def ablegen(l, name, bilder, akte, ton=None, los=None):
    """Writes video-<name>.mp4 with its record. With the light pass on, the version before it too."""
    fps, ziel = l.auftrag["fps"], l.ordner / f"video-{name}.mp4"
    if licht.an(l.auftrag):
        kern.schreibe_video(l.ordner / f"ohne-licht-{name}.mp4", bilder, fps, ton)
        fest = sum(1 << e["bit"] for e in l.auftrag["effekte"] if e["art"] == "fest")
        wolke = kern.weite(regionen.auf_groesse(l.effekte & fest > 0, *bilder.shape[1:3]), bilder.shape[1] // 32) if fest and l.effekte is not None else None
        bilder = licht.auflegen(bilder, licht.glaetten(licht.lies_pass(l.ordner, l.auftrag["licht"], *bilder.shape[:3]), wolke), l.auftrag["licht"])
    kern.schreibe_video(ziel, bilder, fps, ton)
    if l.stufe:
        akte = {**akte, "sicht": l.stufe, "fehlt": l.fehlt}
        if l.fehlt:
            print(f"NOTE not in the video yet: {', '.join(l.fehlt)}. The separate effect stage paints that (profile voll, experimental). Without \"stufe\": \"effekte\" on the effect, the one pass paints it too. Render runs from before this option again for that", flush=True)
    akte = {"video": ziel.name, **akte, "groesse": [bilder.shape[2], bilder.shape[1]], "bilder": len(bilder), "sekunden_gesamt": round(time.time() - los, 1) if los else None, "urteil": None}
    try:
        import mlx.core as mx

        akte["speicher_gb"] = round(mx.get_peak_memory() / 1e9, 1)
    except ImportError:
        pass
    (l.ordner / f"video-{name}.json").write_text(json.dumps(akte, indent=2, ensure_ascii=False) + "\n")
    print(json.dumps({k: akte.get(k) for k in ("video", "groesse", "bilder", "sekunden_gesamt", "speicher_gb")}), flush=True)
    return ziel
