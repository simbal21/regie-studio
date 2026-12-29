"""Change finished videos without computing them completely anew.

Usage:
  aendern <old-run> <new-run>                scene changed: computes only what differs
  objekt <run> <object> [--seed 5]           new seed for one object
  zeit <run> <from> <to> [--seed 5]          new seed for a stretch of time, seconds
  gesicht <run> [object ...]                 recompute faces enlarged
  gross <run> [--nur object ...]             double size with new details, tile by tile
  licht <run>                                only lay the light pass on again, seconds (older runs only, see licht.py)
  verschmelzen <run-a> <run-b> <target.mp4>  soft transition, --text describes what happens in between, --bis-a and --von-b where the cut is

Without --video the newest finished video of the run applies, a draft only if there is nothing finished.
"""

import argparse
import time
from pathlib import Path

import numpy as np

import bearbeiten
import kern
import kette
import lauf as laeufe


def video_von(l, wahl):
    v = (Path(wahl) if Path(wahl).exists() else l.ordner / wahl) if wahl else laeufe.neuestes(l.ordner)
    roh = laeufe.ohne_licht(v)
    return v, roh, kern.lies_video(roh)[0]


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("was", choices=["aendern", "objekt", "zeit", "gesicht", "gross", "licht", "verschmelzen"])
    a.add_argument("lauf")
    a.add_argument("rest", nargs="*")
    a.add_argument("--seed", type=int, default=1)
    a.add_argument("--video")
    a.add_argument("--video-b", help="for verschmelzen the second video")
    a.add_argument("--bis-a", type=int, metavar="FRAME", help="for verschmelzen: the first video counts only up to before this frame, the first is 0")
    a.add_argument("--von-b", type=int, default=0, metavar="FRAME", help="for verschmelzen: the second video counts only from this frame")
    a.add_argument("--nur", nargs="+")
    a.add_argument("--text", default="")
    a.add_argument("--sekunden", type=float, default=1.5, help="length of the invented middle for verschmelzen")
    a.add_argument("--ab", choices=list(kern.AB), help="starting point: neu, stark, mittel, leicht")
    p, a = a, a.parse_args()
    for was, anzahl, sagt in (("aendern", 1, "the new run"), ("objekt", 1, "an object"), ("zeit", 2, "from and to in seconds"), ("verschmelzen", 2, "the second run and the target")):
        if a.was == was and len(a.rest) < anzahl:
            p.error(f"{was} needs {sagt}")
    los, l = time.time(), laeufe.oeffne(a.lauf)
    v, roh, alt = video_von(l, a.video)
    l = laeufe.sicht(l, v)  # only what is already painted in this video gets changed
    gr = lambda m: kern.regionen.auf_groesse(m, *alt.shape[1:3])
    stamm = v.stem.removeprefix("video-")
    akte = {"art": a.was, "aus": str(v), "seed": a.seed} | laeufe.herkunft(v)
    fassung = kette.fassung(akte.get("profil"))  # it is changed with the LTX the video comes from

    if a.was == "licht" and l.auftrag.get("fahrplan"):
        raise SystemExit("The engine's light pass no longer exists for this run: a model paints the light of the effects")
    if a.was == "licht":  # the same video under the same name: src/film/film.js sees by kind and seed what was changed by hand
        laeufe.ablegen(l, stamm, alt, akte | {k: w for k, w in laeufe.akte_von(v).items() if k in ("art", "seed")}, roh, los)
        return
    if a.was == "verschmelzen":
        return verschmelzen(a, l, alt, los, fassung)

    k = kern.Kern(fassung)
    if a.was == "aendern":
        n = laeufe.sicht(laeufe.oeffne(a.rest[0]), v)
        farben = l.farbe, n.farbe
        frei, gruende = bearbeiten.unterschied(l.vier, n.vier, farben, (l.gesetzt, n.gesetzt))
        print("Changed:", ", ".join(gruende) or "nothing in the picture", flush=True)
        if (farben[0] is None) != (farben[1] is None):
            print("NOTE colours not compared, rohfarbe.mp4 is missing in one of the runs", flush=True)
        if any(g.endswith((": colour", ": reference image")) for g in gruende):
            print("NOTE the model reads only text, depth and outlines. It does not see \"farbe\" and reference images: write the colour into the thing's text", flush=True)
        if frei is None:
            raise SystemExit("This affects the whole picture. Compute again: python/video.py " + str(n.ordner))
        if not frei.any():
            aus = alt  # only light or sound
        else:
            aus, info = bearbeiten.teil(k, alt, n.masken, n.auftrag, n.tiefe, kern.weite(gr(frei), 8), seed=a.seed, effekte=n.effekte, streng=n.streng, ab=a.ab or "neu")
            akte |= info
        laeufe.ablegen(n, f"{stamm}-g{a.seed}", aus, akte | {"geaendert": gruende}, roh, los)
        return
    if a.was in ("objekt", "zeit"):
        if a.was == "objekt":
            frei, name = kern.weite(gr(l.masken) == l.nummer(a.rest[0]), 8), a.rest[0]
        else:
            von, bis = (round(float(x) * l.auftrag["fps"]) for x in a.rest)
            frei, name = np.zeros(alt.shape[:3], bool), f"t{von}-{bis}"
            frei[max(0, von) : bis + 1] = True
            if not frei.any():
                raise SystemExit(f"zeit {a.rest[0]} {a.rest[1]}: not inside the video, it lasts {(len(alt) - 1) / l.auftrag['fps']:.1f} s")
        aus, info = bearbeiten.teil(k, alt, l.masken, l.auftrag, l.tiefe, frei, seed=a.seed, effekte=l.effekte, streng=l.streng, ab=a.ab or "neu", umfeld=8 if a.was == "objekt" else 25)
        laeufe.ablegen(l, f"{stamm}-{name}{a.seed}", aus, akte | info, roh, los)
        return
    if a.was == "gesicht":
        wer = a.rest or [o["id"] for o in l.auftrag["objekte"] if o.get("person")]
        if not wer:
            raise SystemExit("No person in the scene, name an object")
        aus, getan = alt, []
        for name in wer:
            kopf = bearbeiten.koepfe(gr(l.masken), l.nummer(name))
            if not kopf.any():
                print(f"{name}: no head visible")
                continue
            hoch = np.median([np.ptp(np.where(x)[0]) + 1 for x in kopf if x.any()])
            zoom = int(np.clip(round(200 / hoch), 1, 3))  # the head should be about 200 pixels high while computing
            aus, info = bearbeiten.teil(k, aus, l.masken, l.auftrag, l.tiefe, kopf, ab=a.ab or "mittel", zoom=zoom, seed=a.seed, rand=40, nur=[name])
            getan.append(f"{name} x{zoom}")
        laeufe.ablegen(l, f"{stamm}-gesicht", aus, akte | {"koepfe": getan}, roh, los)
        return
    for name in a.nur or []:
        l.nummer(name)  # names what there is
    aus, zahl = bearbeiten.hochskalieren(k, alt, l.auftrag, l.masken, l.tiefe, ab=a.ab or "stark", seed=a.seed, nur=a.nur, effekte=l.effekte, streng=l.streng)
    laeufe.ablegen(l, f"{stamm}-x2", aus, akte | {"kacheln": zahl, "nur": a.nur}, roh, los)


def raender(davor, danach):
    """This many frames stay fixed at front and back. LTX computes the first frame alone and then 8 together: in front 8k+1 fit, at the back 8k, else it invents the cell at the seam anew."""
    vorn, hinten = min(25, (davor - 1) // 8 * 8 + 1), min(24, danach // 8 * 8)
    if vorn < 17 or hinten < 16:
        raise SystemExit(f"Not enough frames to morph: {davor} before the cut (17 needed), {danach} after (16 needed). To cut shorter, use a crossfade")
    return vorn, hinten


def verschmelzen(a, l, alt, los, fassung):
    """End of A and start of B stay fixed, the video model invents the middle."""
    lb = laeufe.oeffne(a.rest[0])
    b = video_von(lb, a.video_b)[2]
    if alt.shape[1:] != b.shape[1:]:
        raise SystemExit(f"Both videos need the same size: {alt.shape[2]}x{alt.shape[1]} and {b.shape[2]}x{b.shape[1]}. Choose with --video and --video-b")
    alt, b, fps = alt[: a.bis_a], b[a.von_b :], l.auftrag["fps"]
    nv, nh = raender(len(alt), len(b))
    mitte = max(8, round(a.sekunden * fps / 8) * 8)
    vorn, hinten = alt[-nv:], b[:nh]
    f = np.linspace(0, 1, mitte, dtype=np.float32)[:, None, None, None]
    quelle = np.concatenate([vorn, (vorn[-1:] * (1 - f) + hinten[:1] * f).astype(np.uint8), hinten])
    frei = np.zeros(quelle.shape[:3], bool)
    frei[nv:-nh] = True
    texte = [x["global"] for x in (l.auftrag, lb.auftrag)]
    text = " ".join(t.rstrip(".") + "." for t in [texte[0], a.text or "The camera moves continuously from the first view to the second", *([texte[1]] if texte[1] != texte[0] else [])])
    neu = kern.Kern(fassung).rechne(text=kern.Text(text), tiefe=None, groesse=(alt.shape[2], alt.shape[1]), fps=fps, seed=a.seed, quelle=quelle, frei=frei)
    kern.schreibe_video(a.rest[1], neu[nv:-nh], fps)
    print(f"{a.rest[1]}: {mitte} frames, {len(quelle)} computed, {time.time() - los:.0f} s")


if __name__ == "__main__":
    main()
