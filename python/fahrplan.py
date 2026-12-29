"""Shows without a model what each stage of the chain gets: images and texts exactly as they would go into the model. Plus what lies ready for effects, their light and the sound from the same scene.

Usage: python3 python/fahrplan.py <run> [--profil ltx] [--bogen file.png]
"""

import argparse
import sys
from pathlib import Path
from types import SimpleNamespace

import numpy as np

import bearbeiten
import effekte
import kern
import kette
import lauf as laeufe
import regionen


class Genug(Exception):
    pass


class Mitschrift:
    """Stands in place of a model, remembers the input and aborts."""

    ton = mit_ton = None

    def ganz(self, _, auftrag, masken, tiefe, *, groesse, vorlage=None, effekte=None, **__):
        """Instead of bearbeiten.ganz: the whole shot at once, even if the model computes it in sections."""
        raise Genug(None if vorlage is None else kern.skaliere(vorlage, *groesse[::-1]), tiefe, kern.Text(*regionen.text_aus(auftrag, masken, 0, effekte=effekte)))

    def lang(self, video, text, plan, **_):
        raise Genug(video, None, text(np.arange(len(video))))


def eingabe(l, profil, name, einst):
    """(images or None, depth or None, text) of this stage. Without an earlier state the engine's picture stands in for that of the previous stage."""
    schrift = Mitschrift()
    werk, echt = SimpleNamespace(ltx=schrift, ltx25=schrift, wan=schrift, nur=lambda _: None, ton=None), bearbeiten.ganz
    try:
        bearbeiten.ganz = schrift.ganz
        kette.STUFEN[name][0](werk, l.fuer(name), None, l.auftrag["fps"], l.auftrag["seed"], **einst)
    except Genug as g:
        return g.args
    finally:
        bearbeiten.ganz = echt
    return None, None, kern.Text("")


def zeilen(l, profil=kette.VORGABE):
    """What each stage gets, as text and as image rows: (lines, [(name, images)])."""
    aus, reihen, a = [], [], l.auftrag
    for i, (name, einst) in enumerate(kette.PROFILE[profil], 1):
        if name == "effekte":  # goes at the bottom, one input of its own per effect
            continue
        bilder, tiefe, text = eingabe(l, profil, name, einst)
        sicht = l.fuer(name)
        aus += [f"\n{i}. {name}: {kette.wer(name, einst)[0]}", f"   Text everywhere: {text.kopf}", *(f"   Text in its place: {t}" for t, _ in text.stuecke)]
        if sicht.stufe and sicht.fehlt:
            aus.append(f"   Learns nothing of: {', '.join(sicht.fehlt)}")
        woher = "the result of the previous stage" if i > 1 else "none, starts from noise" if bilder is None else sicht.datei("rohfarbe").name
        aus.append(f"   Image: {woher}" + ("" if tiefe is None else f", depth: {sicht.datei('tiefe').name}") + f", outlines: {sicht.auftrag['masken']}")
        if i == 1:
            reihen += [*([] if bilder is None else [(f"{name}: image", bilder)]), (f"{name}: depth", tiefe)]
    if a.get("fahrplan"):
        spaeter, da = l.fuer("effekte"), dict(kette.PROFILE[profil]).get("effekte")
        mit = [] if da else [e for e in a["effekte"] if "umwelt" in e["stufen"]]
        eigene = [e for e in spaeter.auftrag["effekte"] if e not in mit]
        zu = lambda e, wo: [f"   {e['id']}: {e['start']:.2f} s, grows {e['anstieg']:.2f} s, holds {e['halten']:.2f} s, fades {e['abklingen']:.2f} s, {wo}", *(f"      {s['von']:.2f} to {s['bis']:.2f} s: {s['text']}" for s in e["stuecke"])]
        form = lambda e: f"shape {e.get('form')}, depth {e.get('tiefe')}"
        if mit:
            aus += ["\nEffects: the one pass above paints them too. Place and time", *(z for e in mit for z in zu(e, "light" if e["art"] == "licht" else form(e)))]
        if eigene:
            aus.append(f"\nEffects: {kette.STUFEN['effekte'][1]} paints them, each on its own over an empty background, then placed into the picture by depth. Gets" if da else "\nEffects: this profile does not paint them (profile voll, experimental). Ready is")
        for e in eigene:
            aus += zu(e, f"light map {a['licht']['datei']}, only as a hint of where it falls" if e["art"] == "licht" else form(e))
            if e["art"] == "licht":
                reihen.append((f"light {e['id']}: hint", kern.lies_video(l.ordner / a["licht"]["datei"])[0]))
            elif da and "umwelt" not in e["stufen"] and (was := effekte.eingabe(spaeter, e, a["bilder"], a["fps"], kette.im_format(a, da["breite"]), a["seed"] + e["bit"])):
                nr, auftrag, start, tiefe = was
                aus.append(f"      Text everywhere: {auftrag['global']}")
                if "bild" in effekte.vorgabe(start, da.get("ab", "neu")):
                    aus.append("      Image before: empty and fixed, the rest comes from noise")
                    start = None
                for name, x in (("start frame", start), ("depth", tiefe)):
                    if x is not None:
                        ganz = np.zeros((a["bilder"], *x.shape[1:]), np.uint8)
                        ganz[nr] = x
                        reihen.append((f"effect {e['id']}: {name}", ganz))
            elif (t := l.effekttiefe(e)) is not None:
                reihen.append((f"effect {e['id']}: depth", (t[0] * 255).astype(np.uint8)))
        mehr = [z for z in [*spaeter.auftrag["ablauf"], *(z for o in spaeter.auftrag["objekte"] for z in o["zeitlich"])] if "umwelt" not in z["stufen"] and z["art"] != "ton"]
        if mehr:
            aus += ["\nTexts only for the effect stage, no model reads them yet", *(f"   {z['von']:.2f} to {z['bis']:.2f} s: {z['text']}" for z in mehr)]
        ton = regionen.fuer_stufe(a, "ton")
        laute = [z for z in [*ton["ablauf"], *(z for o in ton["objekte"] for z in o["zeitlich"])] if z["art"] == "ton"]
        if laute:
            aus += ["\nSound: LTX does not get these texts, Claude makes the sounds afterwards", *(f"   {z['von']:.2f} to {z['bis']:.2f} s: {z['text']}" for z in laute)]
    return aus, reihen


def zeitpunkte(auftrag, zahl=5):
    """Shortly before the first effect, shortly after, then evenly to the end."""
    ende, starts = (auftrag["bilder"] - 1) / auftrag["fps"], sorted(e["start"] for e in auftrag.get("effekte", []) if e.get("start", 0) > 0.2)
    if not starts:
        return list(np.linspace(0, ende, zahl))
    return [starts[0] - 0.1, *np.linspace(min(ende, starts[0] + 0.2), ende, zahl - 1)]


def bogen(l, reihen, ziel, breite=384):
    from PIL import Image, ImageDraw, ImageFont

    b0, h0 = l.auftrag["groesse"]
    zeiten, h, rand = zeitpunkte(l.auftrag), round(breite * h0 / b0), 26
    blatt = Image.new("RGB", (breite * len(zeiten), (h + rand) * len(reihen)), "black")
    stift, schrift = ImageDraw.Draw(blatt), ImageFont.load_default(15)
    for z, (name, bilder) in enumerate(reihen):
        for s, t in enumerate(zeiten):
            stift.text((s * breite + 6, z * (h + rand) + 4), f"{name}, {t:.1f} s" if s == 0 else f"{t:.1f} s", "white", schrift)
            if bilder is not None:
                x = bilder[min(len(bilder) - 1, round(t / ((l.auftrag["bilder"] - 1) / l.auftrag["fps"]) * (len(bilder) - 1)))]
                blatt.paste(Image.fromarray(x).convert("RGB").resize((breite, h)), (s * breite, z * (h + rand) + rand))
    blatt.save(ziel)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("lauf", type=Path)
    a.add_argument("--profil", choices=kette.PROFILE, default=kette.VORGABE)
    a.add_argument("--bogen", type=Path, help="images per stage as a board, else fahrplan.png in the run")
    a = a.parse_args()
    l = laeufe.oeffne(a.lauf)
    text, reihen = zeilen(l, a.profil)
    ziel = a.bogen or l.ordner / "fahrplan.png"
    bogen(l, reihen, ziel)
    print("\n".join(text).strip(), f"\n\n{ziel}", file=sys.stdout)


if __name__ == "__main__":
    main()
