"""Chain: video in, video out, stage by stage. The default is one model (LTX), the chain is the slots: each stage is a specialist, exchangeable and switchable on its own.

Usage: .venv-video/bin/python python/kette.py <run>... [--seed 2] [--bis umwelt] [--neu]
Several runs all go through the first stage first, then all through the next: so each model loads only once.

Each stage sees only its cut of the scene (lauf.Lauf.fuer): what is painted later is missing from its image, depth, outlines and text. What exactly it gets is shown by python/fahrplan.py.
The intermediate states lie in <run>/kette/<profile>-s<seed>/ as 1-umwelt.mkv, 2-oberflaeche.mkv ... lossless, with a .mp4 next to it for viewing, plus a record (model, licence, time, memory).
An existing state is reused as long as its settings and all stages before it have stayed the same.
"""

import argparse
import functools
import hashlib
import json
from pathlib import Path

import numpy as np

import bearbeiten
import kern
import lauf as laeufe
import regionen
import speicher


def beide_passen():
    """LTX (12 GB) and Wan (7 GB) side by side? Below that there is never more than one model in memory."""
    return speicher.gesamt() >= 40


class Werk:
    """Keeps loaded models for several shots."""

    ton = None  # where the sound of the first stage should go

    @functools.cached_property
    def ltx(self):
        return kern.Kern()

    @functools.cached_property
    def ltx25(self):
        return kern.Kern("ltx25")

    @functools.cached_property
    def wan(self):
        import wan

        return wan.Wan()

    def nur(self, name):
        """Before loading a model, let go of the others. If they fit side by side, they only give way when room is not enough."""
        import mlx.core as mx

        def weiche(namen=(*kern.LTX, "wan")):
            for n in {*namen} - {name}:
                self.lass(n)

        speicher.weiche = weiche
        if not beide_passen():
            weiche()
            mx.clear_cache()
        elif name in kern.LTX:  # two versions of LTX never sit side by side
            weiche(kern.LTX)

    def lass(self, name):
        self.__dict__.pop(name, None)


def im_format(auftrag, breite):
    """Longer edge breite, both edges divisible by 64, aspect ratio exact."""
    b0, h0 = auftrag["groesse"]
    f = breite / max(b0, h0)
    b, h = round(b0 * f / 64) * 64, round(h0 * f / 64) * 64
    if b * h0 != h * b0:
        raise SystemExit(f"{b0}x{h0} does not come out at {breite:g}. The default is 768x512, portrait 512x768")
    return b, h


def verlaengert(n, takt):
    """Frame numbers up to the next length takt * k + 1. At the end it runs on backwards, so no motion freezes. The excess is dropped later."""
    nr = np.arange(n + (1 - n) % takt)
    return np.where(nr < n, nr, np.maximum(0, 2 * (n - 1) - nr))


# ---------- Stages: (werk, lauf, video, fps, seed, einstellungen) -> (video, fps) ----------

# Pixels per frame at 1152 width, src/pruefung/kosten.js calculates with it. RUHIG: afterwards Wan repaints the filled-in frames. ENDE: they stay as they are, then half the limit from zwischenbilder.py applies
RUHIG, ENDE = {"motiv": 24, "kamera": 48}, {"motiv": 6, "kamera": 20}


def ruhig(l, grenze=RUHIG):
    """Is every second frame enough for the first stage? Compared: walking (20 pixels per frame) stays whole, at a sprint (95) legs and near crates become transparent."""
    f = l.auftrag.get("fluss")
    return bool(f) and all(f[k] <= w for k, w in grenze.items()) and not l.auftrag.get("effekte")


def gemalt(l, nr):
    """In which of these frames does this stage paint an effect whose light or smoke is missing from the engine's picture? (n,) bool, a quarter second further, that is how inexactly the model hits the time."""
    zeit, aus = np.asarray(nr) / l.auftrag["fps"], np.zeros(len(nr), bool)
    for e in l.auftrag["effekte"] if l.auftrag.get("fahrplan") else []:
        aus |= (zeit > e["start"] - 0.25) & (zeit < e["start"] + e["anstieg"] + e["halten"] + e["abklingen"] + 0.25)
    return aus


def umwelt(werk, l, bilder, fps, seed, breite=None, anteil=1, ab="vorlage", takt="auto", zwei=None, treu=False, tiefe=1.0, modell="ltx"):
    """Turns the engine's depth, outlines and texts into real video, from noise (default) or from the colour video (ab="vorlage").

    breite: longer edge, without it the scene's times anteil. modell: which LTX, see kern.LTX.

    takt: "halb" computes every second frame and fills in the rest before the next stage makes the surfaces. Filled in only afterwards, legs fall apart.
    """
    import zwischenbilder

    werk.nur(modell)
    k = getattr(werk, modell)
    farbe = l.farbe if ab == "vorlage" else None
    if ab == "vorlage" and farbe is None:
        raise SystemExit(f"{l.ordner}: rohfarbe.mp4 is missing. This profile starts from the coloured 3D video: render the scene again with --farbvideo")
    n, jedes = len(l.masken), 2 if (ruhig(l, ENDE if farbe is None else RUHIG) if takt == "auto" else takt == "halb") else 1
    s, rate = verlaengert(n, 8 * jedes)[::jedes], l.auftrag["fps"] / jedes
    teil = lambda x: None if x is None else x[s]
    a = regionen.fuers_video(dict(l.auftrag, fps=rate, bilder=len(s)), farbe is not None)
    k.ton, k.mit_ton = None, len(s) <= bearbeiten.FENSTER  # no leftover from the previous run. Sound does not fit together across several sections
    aus = bearbeiten.ganz(k, a, l.masken[s], teil(l.tiefe), groesse=im_format(l.auftrag, breite or max(l.auftrag["groesse"]) * anteil), seed=seed, streng=teil(l.streng), effekte=teil(l.effekte),
                           tiefe_staerke=tiefe, ab=ab, vorlage=teil(farbe), treu=l.figuren[s] if treu else None, zwei_stufen=zwei)
    if k.mit_ton and werk.ton:
        k.ton_datei(str(werk.ton), n / l.auftrag["fps"])
    if farbe is not None:
        aus = kern.licht_halten(aus, farbe[s], frei=gemalt(l, s))  # before the next stage, so that it works on correct light
    return (zwischenbilder.verdoppeln(aus, rate) if jedes == 2 else aus)[:n], l.auftrag["fps"]


def oberflaeche(werk, l, video, fps, seed, breite, plan, figuren=1.0, farbe=1.0, treu=False):
    """Makes real surfaces at full size, structure and motion stay. Without a previous stage, directly from the engine video.

    figuren: share of noise on people and exact things. farbe: how strongly light and colour stay with the reference over large areas.
    """
    werk.nur("wan")
    direkt = video is None  # then the engine's picture is the reference, and it shows no light from effects
    if direkt:
        video = l.farbe
        if video is None:
            raise SystemExit(f"{l.ordner}: rohfarbe.mp4 is missing. This profile starts from the coloured 3D video: render the scene again with --farbvideo")
    jedes, groesse = round(l.auftrag["fps"] / fps), im_format(l.auftrag, breite)
    masken = l.masken[::jedes]
    a = regionen.fuer_oberflaeche(dict(l.auftrag, fps=fps, bilder=len(masken)))
    effekte = l.effekte[::jedes] if l.stufe and l.effekte is not None else None  # what the stage before has already painted, it should recognize as smoke
    text = lambda nr: kern.Text(*regionen.text_aus(a, masken[nr], int(nr[0]), effekte=None if effekte is None else effekte[nr], geordnet=True))
    anteil = None if figuren == 1 else np.where(l.figuren[::jedes], figuren, 1).astype(np.float32)
    aus = werk.wan.lang(video, text, plan, groesse=groesse, seed=seed, fps=fps, treu=treu, anteil=anteil)
    if farbe:
        frei = gemalt(l, np.arange(len(masken)) * jedes)
        aus = kern.farbe_halten(aus, video, farbe, frei=frei if direkt else None)
        if l.farbe is not None:
            aus = kern.farbe_je_figur(aus, kern.skaliere(l.farbe[::jedes], *aus.shape[1:3]), regionen.auf_groesse(masken, *aus.shape[1:3]), [o["nummer"] for o in l.auftrag["objekte"] if o.get("person") or o["genau"] == "exakt"], frei=frei)
    return aus, fps


def menschen(werk, l, video, fps, seed, plan, quelle="scharf", kante=640, hoechstens=3):
    """Recomputes head and shoulders of the most important figures in the tracking crop, with text only for that person.
    This also helps large faces: without street and passers-by in the frame, the puppet becomes a person."""
    import ausschnitt

    g = l.ordner / "gelenke.json"
    if not g.is_file():
        return video, fps
    gelenke, jedes = json.loads(g.read_text())["objekte"], round(l.auftrag["fps"] / fps)
    n, H, B = video.shape[:3]
    masken = regionen.auf_groesse(l.masken[::jedes], H, B)
    wahl = []
    for o in l.auftrag["objekte"]:
        if o.get("person") and o["id"] in gelenke:
            kopf = ausschnitt.kopf(dict(gelenke[o["id"]], bilder=gelenke[o["id"]]["bilder"][::jedes]), H, B)
            if kopf and np.median(kopf[0][:, 2]) > 90:  # below that nobody sees a face
                wo = kopf[1] & (masken == o["nummer"])
                if wo.any():
                    wahl.append((wo.sum(), o, kopf[0], wo))
    if not wahl:
        return video, fps
    werk.nur("wan")
    vorlage = {"scharf": lambda: l.scharf, "roh": lambda: l.farbe, "davor": lambda: None}[quelle]()
    a = regionen.fuer_oberflaeche(dict(l.auftrag, fps=fps, bilder=n))
    aus = video
    for _, o, fenster, wo in sorted(wahl, key=lambda w: -w[0])[:hoechstens]:
        teil = ausschnitt.heraus(video if vorlage is None else kern.skaliere(vorlage[::jedes], H, B), fenster, (kante, kante))
        kopf, stuecke = regionen.text_aus(a, np.where(wo, o["nummer"], 0), nur=[o["id"]])
        text = " ".join([kopf, *(t for t, _ in stuecke)])
        neu = werk.wan.lang(teil, lambda _: text, plan, groesse=(kante, kante), seed=seed, fps=fps)
        aus = ausschnitt.hinein(aus, kern.farbe_halten(neu, ausschnitt.heraus(video, fenster, (kante, kante))), fenster, wo)
    return aus, fps


def effekte(werk, l, video, fps, seed, breite, ab="neu", tiefe=0.6, ab_licht="mittel", hinweis=1.0):
    """Paints what, by the scene's plan, only comes after the base: first the light of the effects onto the picture, then each effect as its own layer in front and behind. Without such effects the video stays as it is.

    tiefe: how firmly the model follows the engine's shape. hinweis: how strongly its light map stands in the start frame, 0 without.
    """
    import effekte as e

    if video is None:
        video = l.fuer("umwelt").farbe
    if fps != l.auftrag["fps"] or len(video) != len(l.masken):
        raise SystemExit(f"Effects: the video has {len(video)} frames at {fps} per second, the scene {len(l.masken)} at {l.auftrag['fps']}")
    groesse, ablage = im_format(l.auftrag, breite), werk.ton and werk.ton.parent
    video, licht = e.schein(werk, l, video, fps, seed, groesse, ab_licht, hinweis, ablage=ablage)
    video, formen = e.male_alle(werk, l, video, fps, seed, groesse, ab, tiefe, ablage)
    for x in licht + formen:
        print("  " + json.dumps(x, ensure_ascii=False), flush=True)
    return video, fps


EINGANG = ("auftrag.json", "rohfarbe.mp4", "rohfarbe-scharf.mp4", "tiefe.mp4", "masken.u8.gz", "rohfarbe-ohne.mp4", "rohfarbe-scharf-ohne.mp4", "tiefe-ohne.mp4", "masken-ohne.u8.gz")  # if the engine changes one of these, no old result is valid any more
EFFEKTE = ("effekte.u8.gz", "licht.mkv", "effekt-*.mkv")  # only counts from the stage that paints effects. Before it, everything stays valid
# The number at the end is the version. Raise it when a stage computes differently (also in regionen.py, kern.py, wan.py), otherwise old results stay valid. src/film/film.js reads it from here
STUFEN = {
    "umwelt": (umwelt, "LTX-2.3 q8 distilled 1.1 + Union-Control", "LTX-2 Community", 3),
    "oberflaeche": (oberflaeche, "FastMetal-5B-QAD (Wan 2.2 TI2V 5B)", "Apache-2.0", 3),
    "menschen": (menschen, "FastMetal-5B-QAD (Wan 2.2 TI2V 5B)", "Apache-2.0", 3),
    "effekte": (effekte, "LTX-2.3 q8 distilled 1.1 + Union-Control", "LTX-2 Community", 5),
}
# VORGABE is also in src/pruefung/kosten.js. ltx is LTX-2.3, entwurf its first part at half size (up to 97 frames the same computation path). ltx25 and entwurf25 are the same with LTX-2.5. The others are slots for several models in a row and start from the coloured 3D video.
VORGABE = "ltx25"
PROFILE = {
    "ltx": [("umwelt", {"ab": "neu"})],
    "entwurf": [("umwelt", {"ab": "neu", "anteil": 0.5, "zwei": False})],
    "schnell": [("umwelt", {"breite": 576}), ("oberflaeche", {"breite": 1152, "plan": [0.45, 0.0]})],
    "voll": [("umwelt", {"breite": 576}), ("oberflaeche", {"breite": 1152, "plan": [0.45, 0.0]}), ("effekte", {"breite": 576})],
    "wan": [("oberflaeche", {"breite": 1152, "plan": [0.75, 0.0]})],
    "ltx25": [("umwelt", {"ab": "neu", "modell": "ltx25"})],
    "entwurf25": [("umwelt", {"ab": "neu", "anteil": 0.5, "zwei": False, "modell": "ltx25"})],
}
ENTWURF = {"ltx": "entwurf", "ltx25": "entwurf25"}  # these compute from noise, their draft is a profile of its own


def wer(name, einst):
    """(model, licence) of a stage with these settings."""
    f = kern.LTX.get(einst.get("modell"))
    return (f["name"], f["lizenz"]) if f else STUFEN[name][1:3]


def fassung(profil):
    """Which LTX (kern.LTX) belongs to this profile. A video is also edited with it. A record without a profile is from LTX-2.3."""
    return next((einst["modell"] for _, einst in PROFILE.get(profil, ()) if "modell" in einst), "ltx")


def gewaehlt(schalter):
    """Which LTX the --profil switch of video.py means."""
    return fassung(VORGABE if schalter in (None, "auto", "allein") else schalter)


def aus_rauschen(profil):
    """Does this profile compute without the coloured 3D video? None is the default."""
    name, einst = PROFILE.get(profil or VORGABE, [("", {})])[0]
    return name == "umwelt" and einst.get("ab", "vorlage") != "vorlage"


def pruefe_bis(profil, bis):
    """Before computing: does this profile have the stage?"""
    namen = [name for name, _ in PROFILE[profil]]
    if bis is not None and bis not in namen:
        raise SystemExit(f"--bis {bis}: profile {profil} only has {', '.join(namen)}")


def zu_sehen(l, profil, bis=None):
    """The cut of what is in the video after this stage, without it at the end of the chain. After the effect stage it is the whole scene."""
    namen = [name for name, _ in PROFILE[profil]]
    return l if "effekte" in namen[: namen.index(bis) + 1 if bis else None] else l.fuer("umwelt")


def ordner_von(l, profil, seed):
    return l.ordner / "kette" / f"{profil}-s{seed}"


def ton(l, profil, seed):
    return ordner_von(l, profil, seed) / "ton.wav"


def schritte(l, profil, seed, bis=None):
    """Per stage (name, settings, key, video file, record of the existing state). The record is None if it is missing or no longer valid. The video file is the lossless one, older states only have the .mp4 next to it."""
    ordner = ordner_von(l, profil, seed)
    ohne_farbe = aus_rauschen(profil)  # then a colour video rendered later does not invalidate anything
    kennung = hashlib.sha256(b"".join(p.read_bytes() for n in EINGANG if (p := l.ordner / n).is_file() and not (ohne_farbe and n.startswith("rohfarbe")))).hexdigest()
    for i, (name, einst) in enumerate(PROFILE[profil], 1):
        if name == "effekte" or any(name in e.get("stufen", ()) for e in l.auftrag.get("effekte", [])):
            kennung = hashlib.sha256(b"".join([kennung.encode(), *(p.read_bytes() for n in EFFEKTE for p in sorted(l.ordner.glob(n)))])).hexdigest()
        kennung = hashlib.sha256(json.dumps([kennung, name, *STUFEN[name][1::2], einst, seed], sort_keys=True).encode()).hexdigest()[:16]
        datei = ordner / f"{i}-{name}.mkv"
        akte = datei.with_suffix(".json")
        alt = json.loads(akte.read_text()) if akte.is_file() and (datei.is_file() or datei.with_suffix(".mp4").is_file()) else {}
        yield name, einst, kennung, datei, alt if alt.get("kennung") == kennung else None
        if name == bis:
            return


def rechne(werk, l, profil=VORGABE, seed=None, bis=None, neu=False, sag=functools.partial(print, flush=True)):
    """All stages of the profile. Returns (frames, rate, records). neu: do not reuse existing states, True for all or the name of one stage."""
    import mlx.core as mx

    seed = l.auftrag["seed"] if seed is None else seed
    ordner = ordner_von(l, profil, seed)
    ordner.mkdir(parents=True, exist_ok=True)
    werk.ton = ordner / "ton.wav"
    video, fps, akten = None, l.auftrag["fps"], []
    for name, einst, kennung, datei, alt in schritte(l, profil, seed, bis):
        if alt and neu not in (True, name):
            video, fps = kern.lies_video(datei if datei.is_file() else datei.with_suffix(".mp4"))
            akten.append(alt)
            sag(f"{name}: reused")
        else:
            los, (f, *_, fassung), (modell, lizenz) = speicher.uhr(), STUFEN[name], wer(name, einst)
            for alter in (".json", ".mkv"):
                datei.with_suffix(alter).unlink(missing_ok=True)  # if computing breaks off, the old result does not count as finished
            mx.reset_peak_memory()
            video, fps = f(werk, l.fuer(name), video, fps, seed, **einst)
            for endung in (".mkv", ".mp4"):
                kern.schreibe_video(datei.with_suffix(endung), video, fps)
            akten.append({"stufe": name, "modell": modell, "lizenz": lizenz, "fassung": fassung, "einstellungen": einst, "seed": seed, "bilder": len(video), "groesse": [video.shape[2], video.shape[1]], "fps": fps,
                          "sekunden": round(speicher.uhr() - los, 1), "spitze_gb": round(mx.get_peak_memory() / 1e9, 1), "kennung": kennung})
            datei.with_suffix(".json").write_text(json.dumps(akten[-1], ensure_ascii=False, indent=1) + "\n")
            sag(f"{name}: {akten[-1]['sekunden']} s, peak {akten[-1]['spitze_gb']} GB, {datei}")
    return video, fps, akten


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("lauf", type=Path, nargs="+")
    a.add_argument("--profil", choices=PROFILE, default=VORGABE)
    a.add_argument("--seed", type=int)
    a.add_argument("--bis", choices=STUFEN, help="stop after this stage, for viewing")
    a.add_argument("--neu", action="store_true", help="do not reuse existing intermediate states")
    a = a.parse_args()
    pruefe_bis(a.profil, a.bis)
    werk = Werk()
    for name, _ in PROFILE[a.profil]:
        for lauf in a.lauf:
            rechne(werk, laeufe.oeffne(lauf), a.profil, a.seed, name, a.neu and name)
        if name == a.bis:
            break


if __name__ == "__main__":
    main()
